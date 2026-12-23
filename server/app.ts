import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  addPlayersSchema,
  createClanSchema,
  gameClanSchema,
  gameMatchSchema,
  gamePlayerSchema,
  inviteSchema,
  GUIDE_KEYS,
  isLeader,
  joinSchema,
  planSchema,
  promisedTo,
  renameSchema,
  roleSchema,
  updateClanSchema,
  warSchema,
  type BattleSide,
  type BattleView,
  type ClanDetail,
  type GameBuild,
  type GameClanView,
  type GamePlayerView,
  type Invite,
  type InvitePreview,
  type Me,
  type MemberResources,
  type Plan,
  type War,
} from "../shared/api.js";
import { brawlOdds, type BrawlOdds } from "../shared/war/brawl.js";
import { hoursBetween, isWarStart } from "../shared/war/calendar.js";
import { MAX_CLAN_MEMBERS, RESOURCE_DAYS, type ResourceDay } from "../shared/war/data.js";
import { scoreMember, type ClanTech } from "../shared/war/engine.js";
import { emptyResources, resourcesSchema } from "../shared/war/resources.js";
import { WAR_OVER_MS, type Copy } from "./game/gameStore.js";
import type { Lookup } from "./game/lookup.js";
import type { Picture } from "./game/pictures.js";
import type { InviteRow, MemberRow, PlanRow, ResourceRow, Store } from "./store.js";

export interface AppUser {
  id: string;
  name: string;
  email: string;
}
export interface AppOptions {
  store: Store;
  getUser: (request: Request) => Promise<AppUser | null>;
  now?: () => Date;
  /** Only there when the site is connected to the game. */
  lookup?: Lookup;
  /** Pictures of eggs and skills, by name. */
  pictures?: ReadonlyMap<string, Picture>;
}
type Env = { Variables: { user: AppUser; member: MemberRow } };

class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 10 letters and digits that are easy to read out. About 49 bits, and codes expire. */
function inviteCode(): string {
  let code = "";
  while (code.length < 10) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Skip the uneven tail so every letter is equally likely.
    if (byte < 256 - (256 % CODE_LETTERS.length)) code += CODE_LETTERS[byte % CODE_LETTERS.length];
  }
  return code;
}

async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  if (!c.req.header("content-type")?.includes("application/json")) throw new ApiError(400, "Send JSON");
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Check what you entered");
  return parsed.data;
}

const toInvite = (row: InviteRow): Invite => ({
  id: row.id,
  code: row.code,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  uses: row.uses,
});
const toPlan = (row: PlanRow): Plan => ({ ...row, spendAt: row.spendAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
/** Old rows pass through the schema so new fields get their defaults. */
const readResources = (row: ResourceRow | null) => {
  const parsed = row ? resourcesSchema.safeParse(row.data) : null;
  return parsed?.success ? parsed.data : emptyResources();
};

export function createApp({ store, getUser, now = () => new Date(), lookup, pictures = new Map() }: AppOptions) {
  const app = new Hono<Env>().basePath("/api");

  app.onError((error, c) => {
    if (error instanceof ApiError) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: "Something went wrong. Try again." }, 500);
  });
  app.notFound((c) => c.json({ error: "Not found" }, 404));

  app.get("/health", (c) => c.json({ ok: true }));

  app.get("/pictures", (c) => c.json([...pictures.keys()]));
  app.get("/pictures/:name", (c) => {
    const picture = pictures.get(c.req.param("name"));
    if (!picture) throw new ApiError(404, "Not found");
    return c.body(picture.bytes, 200, { "content-type": picture.type, "cache-control": "public, max-age=604800", "x-content-type-options": "nosniff" });
  });

  app.get("/me", async (c) => {
    const user = await getUser(c.req.raw);
    const [clans, guides] = user ? await Promise.all([store.clansFor(user.id), store.guidesSeen(user.id)]) : [[], []];
    const me: Me = {
      user,
      clans: clans.map(({ clan, role, members }) => ({ id: clan.id, name: clan.name, tag: clan.tag, server: clan.server, role, members })),
      guides,
    };
    return c.json(me);
  });

  async function liveInvite(code: string) {
    const invite = await store.inviteByCode(code.toUpperCase());
    if (!invite || invite.expiresAt <= now()) throw new ApiError(404, "This invite has expired or was turned off. Ask your clan for a new one.");
    return invite;
  }

  // The one page someone outside the clan can see: its name and size, with a valid code.
  app.get("/invites/:code", async (c) => {
    const invite = await liveInvite(c.req.param("code"));
    const [clan, members, user] = await Promise.all([store.clan(invite.clanId), store.members(invite.clanId), getUser(c.req.raw)]);
    const preview: InvitePreview = {
      clanId: invite.clanId,
      clanName: clan!.name,
      tag: clan!.tag,
      server: clan!.server,
      members: members.length,
      joined: Boolean(user && members.some((m) => m.userId === user.id)),
    };
    return c.json(preview);
  });

  // Everything below needs a signed-in person.
  app.use("*", async (c, next) => {
    const user = await getUser(c.req.raw);
    if (!user) throw new ApiError(401, "Sign in first");
    c.set("user", user);
    await next();
  });

  app.put("/me/guides/:guide", async (c) => {
    const guide = GUIDE_KEYS.find((key) => key === c.req.param("guide"));
    if (!guide) throw new ApiError(404, "Not found");
    await store.sawGuide(c.var.user.id, guide);
    return c.json({ ok: true });
  });

  app.post("/invites/:code/join", async (c) => {
    const { playerName } = await body(c, joinSchema);
    const invite = await liveInvite(c.req.param("code"));
    if (await store.memberByUser(invite.clanId, c.var.user.id)) return c.json({ clanId: invite.clanId });
    const result = await store.join(invite, c.var.user.id, playerName, MAX_CLAN_MEMBERS);
    if (result === "full") throw new ApiError(409, `This clan is full (${MAX_CLAN_MEMBERS} members).`);
    if (result === "gone") throw new ApiError(404, "This invite has expired or was turned off. Ask your clan for a new one.");
    return c.json({ clanId: invite.clanId });
  });

  app.post("/clans", async (c) => {
    const input = await body(c, createClanSchema);
    if ((await store.clansFor(c.var.user.id)).length >= 10) throw new ApiError(409, "You can be in 10 clans at most.");
    const clan = await store.createClan({ ...input, userId: c.var.user.id });
    return c.json({ id: clan.id }, 201);
  });

  /* One clan. Anyone who isn't in it gets the same answer as for a clan that doesn't exist. */
  const clan = new Hono<Env>();
  clan.use("*", async (c, next) => {
    const clanId = c.req.param("clanId") ?? "";
    const member = UUID.test(clanId) ? await store.memberByUser(clanId, c.var.user.id) : null;
    if (!member) throw new ApiError(404, "Clan not found");
    c.set("member", member);
    await next();
  });
  const needLeader = (c: Context<Env>) => {
    if (!isLeader(c.var.member.role)) throw new ApiError(403, "Only clan leaders can do this");
  };
  const needOwner = (c: Context<Env>) => {
    if (c.var.member.role !== "owner") throw new ApiError(403, "Only the clan's owner can do this");
  };
  const otherMember = async (c: Context<Env>, id: string) => {
    const target = (await store.members(c.var.member.clanId)).find((m) => m.id === id);
    if (!target) throw new ApiError(404, "Member not found");
    if (target.id === c.var.member.id) throw new ApiError(400, "Pick someone else");
    return target;
  };
  /** Someone else changed it a moment before. */
  const changed = () => new ApiError(409, "The clan just changed. Reload and try again.");
  const needAccount = (target: MemberRow) => {
    if (target.userId === null) throw new ApiError(409, `${target.name} hasn't joined with an account yet.`);
  };
  const warParam = (c: Context<Env>) => {
    const start = c.req.param("start") ?? "";
    if (!isWarStart(start)) throw new ApiError(400, "A war starts on a Tuesday");
    return start;
  };

  clan.get("/", async (c) => {
    const { member } = c.var;
    const [row, members] = await Promise.all([store.clan(member.clanId), store.members(member.clanId)]);
    const detail: ClanDetail = {
      id: row!.id,
      name: row!.name,
      tag: row!.tag,
      server: row!.server,
      tech: row!.tech,
      role: member.role,
      memberId: member.id,
      members: members.map((m) => ({ id: m.id, name: m.name, role: m.role, joinedAt: m.joinedAt.toISOString(), onSite: m.userId !== null })),
    };
    return c.json(detail);
  });
  clan.patch("/", async (c) => {
    needLeader(c);
    const patch = await body(c, updateClanSchema);
    if (patch.name !== undefined || patch.tag !== undefined) needOwner(c);
    await store.updateClan(c.var.member.clanId, { ...patch, tech: patch.tech as ClanTech | undefined });
    return c.json({ ok: true });
  });
  clan.delete("/", async (c) => {
    needOwner(c);
    await store.deleteClan(c.var.member.clanId);
    return c.json({ ok: true });
  });

  /* Members */
  clan.patch("/me", async (c) => {
    const { playerName } = await body(c, renameSchema);
    await store.updateMember(c.var.member.id, { name: playerName });
    return c.json({ ok: true });
  });
  clan.post("/leave", async (c) => {
    if (c.var.member.role === "owner") throw new ApiError(409, "Make someone else the owner before you leave, or delete the clan.");
    if (!(await store.removeMember(c.var.member.id, ["leader", "member"]))) throw changed();
    return c.json({ ok: true });
  });
  clan.post("/members", async (c) => {
    needLeader(c);
    const { names } = await body(c, addPlayersSchema);
    if ((await store.addPlayers(c.var.member.clanId, names, MAX_CLAN_MEMBERS)) === "full")
      throw new ApiError(409, `That's more than ${MAX_CLAN_MEMBERS} members. Nobody was added.`);
    return c.json({ ok: true }, 201);
  });
  clan.patch("/members/:id", async (c) => {
    needOwner(c);
    const { role } = await body(c, roleSchema);
    const target = await otherMember(c, c.req.param("id"));
    needAccount(target);
    if (!(await store.updateMember(target.id, { role }))) throw changed();
    return c.json({ ok: true });
  });
  clan.delete("/members/:id", async (c) => {
    needLeader(c);
    const target = await otherMember(c, c.req.param("id"));
    if (target.role === "owner") throw new ApiError(403, "The owner can't be removed.");
    if (target.role === "leader") needOwner(c);
    if (!(await store.removeMember(target.id, c.var.member.role === "owner" ? ["leader", "member"] : ["member"]))) throw changed();
    return c.json({ ok: true });
  });
  clan.post("/members/:id/owner", async (c) => {
    needOwner(c);
    const target = await otherMember(c, c.req.param("id"));
    needAccount(target);
    if (!(await store.transferOwner(c.var.member.clanId, c.var.member.id, target.id))) throw changed();
    return c.json({ ok: true });
  });

  /* Resources: a member writes and reads their own. Leaders read everyone's, and can fill in for someone. */
  const toResources = (memberId: string, row: ResourceRow | null, members: MemberRow[]): MemberResources => ({
    memberId,
    data: readResources(row),
    updatedAt: row?.updatedAt.toISOString() ?? null,
    reportedBy: row?.updatedBy && row.updatedBy !== memberId ? (members.find((m) => m.id === row.updatedBy)?.name ?? null) : null,
  });
  const readBody = async (c: Context<Env>) => {
    const data = await body(c, resourcesSchema);
    if (data.slots.length > data.slotCount) throw new ApiError(400, "More eggs in slots than slots");
    return data;
  };
  clan.get("/resources/me", async (c) => {
    const [row, members] = await Promise.all([store.resourcesFor(c.var.member.id), store.members(c.var.member.clanId)]);
    return c.json(toResources(c.var.member.id, row, members));
  });
  clan.put("/resources/me", async (c) => {
    const updatedAt = await store.saveResources(c.var.member.id, await readBody(c), c.var.member.id);
    return c.json({ updatedAt: updatedAt.toISOString() });
  });
  clan.put("/resources/:id", async (c) => {
    needLeader(c);
    const target = (await store.members(c.var.member.clanId)).find((m) => m.id === c.req.param("id"));
    if (!target) throw new ApiError(404, "Member not found");
    const updatedAt = await store.saveResources(target.id, await readBody(c), c.var.member.id);
    return c.json({ updatedAt: updatedAt.toISOString() });
  });
  clan.get("/resources", async (c) => {
    needLeader(c);
    const { clanId } = c.var.member;
    const [members, rows] = await Promise.all([store.members(clanId), store.resources(clanId)]);
    const byMember = new Map(rows.map((row) => [row.memberId, row]));
    return c.json(members.map((m) => toResources(m.id, byMember.get(m.id) ?? null, members)));
  });

  /* Rosters and builds from the game. Leaders see the clan, everyone sees their own. */
  const needLookup = () => {
    if (!lookup) throw new ApiError(404, "Not found");
    return lookup;
  };
  const ages = (copy: Copy) => ({ asOf: copy.data?.asOf ?? null, readAt: copy.fetchedAt.toISOString() });
  const toBuild = (copy: Copy<"player"> | null | undefined): GameBuild | null => (copy?.data ? { ...copy.data, ...ages(copy) } : null);
  async function gameClan(clanId: string, refresh = false): Promise<GameClanView> {
    const off: GameClanView = { on: false, id: null, clan: null, missing: false, updating: false, stuck: false, buildsLeft: 0, players: [], gone: [] };
    if (!lookup) return off;
    const [row, members] = await Promise.all([store.clan(clanId), store.members(clanId)]);
    if (!row?.gameId) return { ...off, on: true };
    await store.sawGame(clanId);
    const memberOf = new Map(members.flatMap((m) => (m.gameId ? [[m.gameId, m.id] as const] : [])));
    // Only builds of people who are in the clan here. The rest stay a name on the roster.
    const { copy, builds, updating, stuck, buildsLeft } = await lookup.clan(row.gameId, [...memberOf.keys()], { refresh });
    const server = copy?.data?.server ?? null;
    if (server !== null && row.server === null) await store.fillServer(clanId, server);
    const roster = copy?.data?.members ?? [];
    const buildOf = new Map(builds.map((b) => [b.id, b]));
    const only = <T>(list: T[]) => (list.length === 1 ? list[0]! : null);
    const alike = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    return {
      on: true,
      id: row.gameId,
      clan: copy?.data ? { name: copy.data.name, techPercent: copy.data.techPercent, server, ...ages(copy) } : null,
      missing: copy !== null && copy.data === null,
      updating,
      stuck,
      buildsLeft,
      players: roster.map((p) => {
        const free = memberOf.has(p.id) || roster.filter((x) => alike(x.name, p.name)).length > 1 ? [] : members.filter((m) => !m.gameId && alike(m.name, p.name));
        const build = buildOf.get(p.id);
        return { ...p, build: toBuild(build), hidden: build?.data === null, memberId: memberOf.get(p.id) ?? null, sameName: only(free)?.id ?? null };
      }),
      gone: copy?.data ? members.filter((m) => m.gameId && !roster.some((p) => p.id === m.gameId)).map((m) => m.id) : [],
    };
  }
  /** Players in the clan nobody here is tied to yet. */
  async function freePlayers(clanId: string) {
    const [row, members] = await Promise.all([store.clan(clanId), store.members(clanId)]);
    const roster = row?.gameId ? await lookup!.roster(row.gameId) : [];
    return roster.filter((p) => !members.some((m) => m.gameId === p.id)).map(({ id, name }) => ({ id, name }));
  }
  async function gamePlayer(member: MemberRow): Promise<GamePlayerView> {
    const none: GamePlayerView = { on: Boolean(lookup), id: null, build: null, missing: false, updating: false, stuck: false, choices: [] };
    if (!lookup) return none;
    if (!member.gameId) return { ...none, choices: await freePlayers(member.clanId) };
    const { copy, updating, stuck } = await lookup.player(member.gameId);
    return { ...none, id: member.gameId, build: toBuild(copy), missing: copy !== null && copy.data === null, updating, stuck };
  }
  clan.get("/game", async (c) => {
    needLeader(c);
    return c.json(await gameClan(c.var.member.clanId));
  });
  /** Every new clan costs a read, so one person can only try so many. */
  const tries = new Map<string, number[]>();
  const slowDown = (userId: string) => {
    const recent = (tries.get(userId) ?? []).filter((at) => +now() - at < 3_600_000);
    if (recent.length >= 10) throw new ApiError(409, "That's a lot of clans. Try again in an hour.");
    tries.set(userId, [...recent, +now()]);
  };
  clan.put("/game", async (c) => {
    needLeader(c);
    needLookup();
    const { id } = await body(c, gameClanSchema);
    const row = (await store.clan(c.var.member.clanId))!;
    if (id && row.gameId !== id) slowDown(c.var.user.id);
    if (row.gameId !== id) await store.linkClan(row.id, id);
    return c.json({ ok: true });
  });
  clan.post("/game/refresh", async (c) => {
    needLeader(c);
    needLookup();
    return c.json(await gameClan(c.var.member.clanId, true));
  });
  clan.post("/game/match", async (c) => {
    needLeader(c);
    needLookup();
    const { match, add } = await body(c, gameMatchSchema);
    const { clanId } = c.var.member;
    const { players } = await gameClan(clanId);
    const free = new Map(players.filter((p) => !p.memberId).map((p) => [p.id, p]));
    for (const { playerId, memberId } of match) if (free.has(playerId) && (await store.linkMember(clanId, memberId, playerId))) free.delete(playerId);
    const fresh = add.flatMap((id) => (free.has(id) ? [{ gameId: id, name: free.get(id)!.name.trim().slice(0, 30) || "Unnamed" }] : []));
    if (fresh.length && (await store.addFromGame(clanId, fresh, MAX_CLAN_MEMBERS)) === "full") throw new ApiError(409, `That's more than ${MAX_CLAN_MEMBERS} members. Nobody was added.`);
    return c.json({ ok: true });
  });
  const someone = async (c: Context<Env>) => {
    const id = c.req.param("id");
    if (id === "me" || id === c.var.member.id) return c.var.member;
    needLeader(c);
    return otherMember(c, id ?? "");
  };
  clan.get("/game/members/:id", async (c) => c.json(await gamePlayer(await someone(c))));
  clan.put("/game/members/:id", async (c) => {
    const target = await someone(c);
    needLookup();
    const { id } = await body(c, gamePlayerSchema);
    const free = id === null || id === target.gameId || (await freePlayers(target.clanId)).some((p) => p.id === id);
    if (!free || !(await store.linkMember(target.clanId, target.id, id))) throw new ApiError(409, "Someone else is matched to this player, or they left the clan in the game.");
    return c.json({ ok: true });
  });

  /* Invites */
  clan.get("/invites", async (c) => {
    needLeader(c);
    const rows = await store.invites(c.var.member.clanId);
    return c.json(rows.filter((row) => row.expiresAt > now()).map(toInvite));
  });
  clan.post("/invites", async (c) => {
    needLeader(c);
    const { days } = await body(c, inviteSchema);
    if ((await store.invites(c.var.member.clanId)).length >= 20) throw new ApiError(409, "Turn off an old invite first.");
    const expiresAt = new Date(now().getTime() + days * 86_400_000);
    const row = await store.createInvite({ clanId: c.var.member.clanId, code: inviteCode(), createdBy: c.var.member.id, expiresAt });
    return c.json(toInvite(row), 201);
  });
  clan.delete("/invites/:id", async (c) => {
    needLeader(c);
    if (UUID.test(c.req.param("id"))) await store.deleteInvite(c.var.member.clanId, c.req.param("id"));
    return c.json({ ok: true });
  });

  /* The war: scores are for the whole clan to see, leaders keep them. */
  clan.get("/wars/:start", async (c) => {
    const start = warParam(c);
    const row = await store.war(c.var.member.clanId, start);
    const war: War = row ? { start: row.start, opponent: row.opponent, days: row.days, updatedAt: row.updatedAt.toISOString() } : { start, opponent: "", days: {}, updatedAt: null };
    return c.json(war);
  });
  clan.put("/wars/:start", async (c) => {
    needLeader(c);
    const start = warParam(c);
    const war = await body(c, warSchema);
    await store.saveWar(c.var.member.clanId, { start, opponent: war.opponent, days: war.days as War["days"] });
    return c.json({ ok: true });
  });

  /* The brawl on Day 6, played out from both clans' builds. The clan faced belongs to one war. */
  const toSide = (copy: Copy<"lineup"> | undefined): BattleSide | null => {
    if (!copy?.data) return null;
    const { name, server, members, fighters, others, war, techAsOf } = copy.data;
    const all: { name: string | null; power: number }[] = [...fighters.map(({ name, power }) => ({ name, power })), ...others.map((power) => ({ name: null, power }))];
    const strongest = all.reduce((a, b) => (b.power > a.power ? b : a), { name: null, power: 0 });
    return { name, server, members, war, techAsOf, strongest, unseen: others.length, power: all.reduce((sum, p) => sum + p.power, 0), ...ages(copy) };
  };
  /** Playing it out takes a second, so the answer is kept until either clan's record changes. */
  const played = new Map<string, Promise<BrawlOdds>>();
  function play(ours: Copy<"lineup">, theirs: Copy<"lineup">) {
    const key = [ours, theirs].map((c) => [c.id, c.data!.asOf ?? +c.fetchedAt, c.data!.techAsOf].join()).join("/");
    let odds = played.get(key);
    if (!odds) {
      // With one side's war tech unknown, both count as equal in it.
      const none = { damage: 0, health: 0 };
      const lineup = (a: Copy<"lineup">, b: Copy<"lineup">) => ({ ...a.data!, war: a.data!.war ?? b.data!.war ?? none });
      odds = brawlOdds(lineup(ours, theirs), lineup(theirs, ours));
      odds.catch(() => played.delete(key));
      played.set(key, odds);
      if (played.size > 100) played.delete(played.keys().next().value!);
    }
    return odds;
  }
  async function battle(clanId: string, start: string, refresh = false): Promise<BattleView> {
    const view: BattleView = { on: Boolean(lookup?.lineups), id: null, needsOurs: false, missing: null, updating: false, stuck: false, ours: null, theirs: null, odds: null };
    if (!lookup?.lineups) return view;
    const [row, war] = await Promise.all([store.clan(clanId), store.war(clanId, start)]);
    view.needsOurs = !row?.gameId;
    view.id = war?.opponentGameId ?? null;
    // Wars that are over have no lineups any more.
    if (!view.id || +now() - Date.parse(start) >= WAR_OVER_MS) return view;
    await store.sawGame(clanId);
    const { copies, waiting, stuck } = await lookup.battle([view.id, ...(row!.gameId ? [row!.gameId] : [])], { refresh });
    const ours = copies.find((c) => c.id === row!.gameId);
    const theirs = copies.find((c) => c.id === view.id);
    Object.assign(view, { updating: waiting.length > 0, stuck, ours: toSide(ours), theirs: toSide(theirs), missing: theirs?.data === null ? "theirs" : ours?.data === null ? "ours" : null });
    if (theirs?.data && !war!.opponent) await store.nameOpponent(clanId, start, theirs.data.name.slice(0, 40));
    if (ours?.data && theirs?.data) view.odds = await play(ours, theirs);
    return view;
  }
  clan.get("/wars/:start/battle", async (c) => c.json(await battle(c.var.member.clanId, warParam(c))));
  clan.post("/wars/:start/battle/refresh", async (c) => {
    needLeader(c);
    needLookup();
    return c.json(await battle(c.var.member.clanId, warParam(c), true));
  });
  clan.put("/wars/:start/battle", async (c) => {
    needLeader(c);
    needLookup();
    const start = warParam(c);
    const { id } = await body(c, gameClanSchema);
    const { clanId } = c.var.member;
    const [row, war] = await Promise.all([store.clan(clanId), store.war(clanId, start)]);
    if (id && id === row!.gameId) throw new ApiError(400, "That's your own clan. Paste the link to the clan you're facing.");
    if (+now() - Date.parse(start) >= WAR_OVER_MS) throw new ApiError(409, "That war is over.");
    if (id && war?.opponentGameId !== id) slowDown(c.var.user.id);
    if ((war?.opponentGameId ?? null) !== id) await store.linkOpponent(clanId, start, id);
    return c.json({ ok: true });
  });

  /* Snipe plans: leaders see it all, a member sees only what they are asked to do. */
  clan.get("/wars/:start/plans", async (c) => {
    const plans = (await store.plans(c.var.member.clanId, warParam(c))).map(toPlan);
    if (isLeader(c.var.member.role)) return c.json(plans);
    const mine = plans
      .map((plan) => ({
        ...plan,
        theirReserve: 0,
        cushionPercent: 0,
        exclude: [],
        callUps: plan.callUps.filter((call) => call.memberId === c.var.member.id),
      }))
      .filter((plan) => plan.callUps.length > 0);
    return c.json(mine);
  });
  const dayParam = (c: Context<Env>) => {
    const day = Number(c.req.param("day"));
    if (!(RESOURCE_DAYS as readonly number[]).includes(day)) throw new ApiError(400, "Pick a day from 1 to 5");
    return day as ResourceDay;
  };
  clan.put("/wars/:start/plans/:day", async (c) => {
    needLeader(c);
    const start = warParam(c);
    const day = dayParam(c);
    const input = await body(c, planSchema);
    const { clanId } = c.var.member;
    const [row, members, resources, plans] = await Promise.all([
      store.clan(clanId),
      store.members(clanId),
      store.resources(clanId),
      store.plans(clanId, start),
    ]);
    const chosen = members.filter((m) => input.memberIds.includes(m.id));
    if (chosen.length !== new Set(input.memberIds).size) throw new ApiError(400, "Someone on the list isn't in the clan any more");
    const spendAt = new Date(input.spendAt);
    // The server works the numbers out itself instead of trusting the page.
    const callUps = chosen.map((m) => {
      const saved = resources.find((r) => r.memberId === m.id) ?? null;
      const { total, lines } = scoreMember(readResources(saved), {
        day,
        clanTech: row!.tech,
        hoursUntilSpend: hoursBetween(now(), spendAt),
        hoursSinceUpdate: saved ? hoursBetween(saved.updatedAt, now()) : 0,
        exclude: [...input.exclude, ...promisedTo(plans, m.id, day, now())],
      });
      return { memberId: m.id, total, tasks: lines.map(({ task, points, group }) => ({ task, points, group })) };
    });
    await store.savePlan(clanId, start, { day, spendAt, cushionPercent: input.cushionPercent, theirReserve: input.theirReserve, exclude: input.exclude, note: input.note, callUps }, c.var.member.id);
    return c.json({ ok: true });
  });
  clan.delete("/wars/:start/plans/:day", async (c) => {
    needLeader(c);
    await store.deletePlan(c.var.member.clanId, warParam(c), dayParam(c));
    return c.json({ ok: true });
  });

  app.route("/clans/:clanId", clan);
  return app;
}
