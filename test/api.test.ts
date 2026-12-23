import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AppUser } from "../server/app.js";
import { memoryGameStore } from "../server/game/gameStore.js";
import { createLookup } from "../server/game/lookup.js";
import type { BattleView } from "../shared/api.js";
import { SAMPLE_CLAN, SAMPLE_RIVAL, sampleConnector, samplePlayer } from "../server/game/sample.js";
import { memoryStore } from "../server/memoryStore.js";
import { migrate } from "../server/migrate.js";
import { pgStore } from "../server/pgStore.js";
import type { Store } from "../server/store.js";
import type { ClanDetail, GameClanView, GamePlayerView, Invite, MemberResources, Plan } from "../shared/api.js";

const url = process.env.TEST_DATABASE_URL;
const NOW = new Date("2026-12-23T18:00:00Z");
const WAR = "2026-12-22";
const people = ["olivia", "liam", "maya", "stranger", ...Array.from({ length: 50 }, (_, i) => `extra${i}`)];

const backends: [string, () => Promise<Store>][] = [["memory", async () => memoryStore()]];
let pool: pg.Pool | undefined;
if (url) {
  backends.push([
    "postgres",
    async () => {
      await pool!.query('TRUNCATE clans, members, resources, invites, wars, plans, "user" CASCADE');
      await pool!.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
         SELECT n, n, n || '@example.com', false, now(), now() FROM unnest($1::text[]) n`,
        [people],
      );
      return pgStore(pool!);
    },
  ]);
}
beforeAll(async () => {
  if (!url) return;
  if (!/test/.test(new URL(url).pathname)) throw new Error("TEST_DATABASE_URL has to name a test database: the tests empty it");
  pool = new pg.Pool({ connectionString: url });
  await migrate(pool);
});
afterAll(() => pool?.end());

const getUser = async (request: Request): Promise<AppUser | null> => {
  const id = request.headers.get("x-user");
  return id ? { id, name: id, email: `${id}@example.com` } : null;
};

describe.each(backends)("%s", (backend, makeStore) => {
  let app: ReturnType<typeof createApp>;
  let now: Date;
  beforeEach(async () => {
    now = NOW;
    app = createApp({
      store: await makeStore(),
      now: () => now,
      getUser,
    });
  });

  async function call<T = Record<string, unknown>>(user: string | null, method: string, path: string, json?: unknown) {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { ...(user && { "x-user": user }), ...(json !== undefined && { "content-type": "application/json" }) },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
    return { status: response.status, body: (await response.json()) as T };
  }
  const status = async (...args: Parameters<typeof call>) => (await call(...args)).status;

  /** Olivia owns, Liam leads, Maya is a member. */
  async function setUp() {
    const { body } = await call<{ id: string }>("olivia", "POST", "/clans", { name: "Iron Oath", tag: "OATH", playerName: "Olivia" });
    const clan = `/clans/${body.id}`;
    const invite = (await call<Invite>("olivia", "POST", `${clan}/invites`, {})).body;
    for (const who of ["liam", "maya"]) expect(await status(who, "POST", `/invites/${invite.code}/join`, { playerName: who })).toBe(200);
    const detail = (await call<ClanDetail>("olivia", "GET", clan)).body;
    const id = (name: string) => detail.members.find((m) => m.name === name)!.id;
    expect(await status("olivia", "PATCH", `${clan}/members/${id("liam")}`, { role: "leader" })).toBe(200);
    return { clan, invite, id };
  }

  it("needs a sign-in for everything but the invite page", async () => {
    const { clan, invite } = await setUp();
    expect(await status(null, "GET", clan)).toBe(401);
    expect(await status(null, "POST", "/clans", { name: "x", playerName: "x" })).toBe(401);
    expect(await call(null, "GET", `/invites/${invite.code}`)).toMatchObject({ status: 200, body: { clanName: "Iron Oath", members: 3, joined: false } });
    expect((await call(null, "GET", "/me")).body).toEqual({ user: null, clans: [], guides: [] });
  });

  it("hides a clan from everyone outside it, on every address", async () => {
    const { clan, id } = await setUp();
    const addresses: [string, string, unknown?][] = [
      ["GET", ""], ["PATCH", "", { name: "Mine" }], ["DELETE", ""], ["GET", "/resources"], ["GET", "/resources/me"], ["PUT", "/resources/me", {}],
      ["PUT", `/resources/${id("maya")}`, {}], ["POST", "/members", { names: ["x"] }],
      ["GET", "/invites"], ["POST", "/invites", {}], ["GET", `/wars/${WAR}`], ["PUT", `/wars/${WAR}`, {}], ["GET", `/wars/${WAR}/plans`],
      ["DELETE", `/wars/${WAR}/plans/2`], ["PATCH", `/members/${id("maya")}`, { role: "leader" }], ["DELETE", `/members/${id("maya")}`],
      ["POST", `/members/${id("maya")}/owner`], ["POST", "/leave"], ["PATCH", "/me", { playerName: "x" }],
    ];
    for (const [method, path, json] of addresses) expect([path, await status("stranger", method, clan + path, json)]).toEqual([path, 404]);
    expect(await status("stranger", "GET", "/clans/not-a-real-id")).toBe(404);
  });

  it("keeps leaders' work away from plain members", async () => {
    const { clan, id } = await setUp();
    const addresses: [string, string, unknown?][] = [
      ["GET", "/resources"], ["GET", "/invites"], ["POST", "/invites", {}], ["PATCH", "", { tech: {} }], ["PUT", `/wars/${WAR}`, {}],
      ["PUT", `/wars/${WAR}/plans/2`, { spendAt: NOW.toISOString(), memberIds: [id("maya")] }], ["DELETE", `/wars/${WAR}/plans/2`],
      ["PUT", `/resources/${id("liam")}`, {}], ["PUT", `/resources/${id("maya")}`, {}], ["POST", "/members", { names: ["x"] }],
      ["DELETE", `/members/${id("liam")}`], ["PATCH", `/members/${id("liam")}`, { role: "member" }], ["DELETE", ""],
    ];
    for (const [method, path, json] of addresses) expect([method + path, await status("maya", method, clan + path, json)]).toEqual([method + path, 403]);
  });

  it("lets only the owner appoint leaders, hand over or delete the clan", async () => {
    const { clan, id } = await setUp();
    expect(await status("liam", "PATCH", `${clan}/members/${id("maya")}`, { role: "leader" })).toBe(403);
    expect(await status("liam", "DELETE", `${clan}/members/${id("Olivia")}`)).toBe(403);
    expect(await status("liam", "POST", `${clan}/members/${id("liam")}/owner`)).toBe(403);
    expect(await status("liam", "DELETE", clan)).toBe(403);
    expect(await status("liam", "PATCH", clan, { name: "Liam's" })).toBe(403);
    expect(await status("olivia", "PATCH", `${clan}/members/${id("maya")}`, { role: "owner" })).toBe(400);
    expect(await status("olivia", "PATCH", `${clan}/members/${id("Olivia")}`, { role: "member" })).toBe(400);

    expect(await status("olivia", "POST", `${clan}/leave`)).toBe(409);
    expect(await status("olivia", "POST", `${clan}/members/${id("maya")}/owner`)).toBe(200);
    expect((await call("maya", "GET", clan)).body).toMatchObject({ role: "owner" });
    expect((await call("olivia", "GET", clan)).body).toMatchObject({ role: "leader" });
    expect(await status("olivia", "POST", `${clan}/leave`)).toBe(200);
    expect(await status("olivia", "GET", clan)).toBe(404);
  });

  it("has one owner after a transfer, and the old one can't do it again", async () => {
    const { clan, id } = await setUp();
    // Two at once: one goes through, and the clan still has one owner.
    const both = await Promise.all(["liam", "maya"].map((who) => status("olivia", "POST", `${clan}/members/${id(who)}/owner`)));
    expect(both.filter((x) => x === 200)).toHaveLength(1);
    const { members } = (await call<ClanDetail>("olivia", "GET", clan)).body;
    expect(members.filter((m) => m.role === "owner")).toHaveLength(1);
    expect(members.find((m) => m.name === "Olivia")!.role).toBe("leader");
    expect(await status("olivia", "POST", `${clan}/members/${id("maya")}/owner`)).toBe(403);
  });

  it("keeps an owner when the new one leaves or is removed at the same moment", async () => {
    for (const race of [["maya", "POST", "/leave"], ["liam", "DELETE", "/members/maya"], ["olivia", "PATCH", "/members/maya", { role: "leader" }]] as const) {
      const { clan, id } = await setUp();
      const [who, method, path, input] = race;
      const answers = await Promise.all([
        status("olivia", "POST", `${clan}/members/${id("maya")}/owner`),
        status(who, method, clan + path.replace("maya", id("maya")), input),
      ]);
      for (const answer of answers) expect([200, 403, 404, 409]).toContain(answer);
      const { members } = (await call<ClanDetail>("olivia", "GET", clan)).body;
      expect(members.filter((m) => m.role === "owner")).toHaveLength(1);
      await call(members.find((m) => m.role === "owner")!.name.toLowerCase(), "DELETE", clan);
    }
  });

  it("lets leaders remove members and players, only the owner remove a leader, and no one the owner", async () => {
    const { clan, invite, id } = await setUp();
    await call("extra1", "POST", `/invites/${invite.code}/join`, { playerName: "Second" });
    await call("olivia", "POST", `${clan}/members`, { names: ["Rook"] });
    const now = async (name: string) => (await call<ClanDetail>("olivia", "GET", clan)).body.members.find((m) => m.name === name)!.id;
    await call("olivia", "PATCH", `${clan}/members/${await now("Second")}`, { role: "leader" });

    expect(await status("maya", "DELETE", `${clan}/members/${await now("Rook")}`)).toBe(403);
    expect(await status("liam", "DELETE", `${clan}/members/${await now("Rook")}`)).toBe(200);
    expect(await status("liam", "DELETE", `${clan}/members/${id("maya")}`)).toBe(200);
    expect(await status("liam", "DELETE", `${clan}/members/${await now("Second")}`)).toBe(403);
    expect(await status("liam", "DELETE", `${clan}/members/${id("Olivia")}`)).toBe(403);
    expect(await status("olivia", "DELETE", `${clan}/members/${await now("Second")}`)).toBe(200);
    expect((await call<ClanDetail>("olivia", "GET", clan)).body.members.map((m) => m.name)).toEqual(["Olivia", "liam"]);
  });

  it("has the database refuse a clan with no owner", async () => {
    const { clan, id } = await setUp();
    if (backend !== "postgres") return;
    await expect(pool!.query("DELETE FROM members WHERE id = $1", [id("Olivia")])).rejects.toThrow("A clan needs an owner");
    await expect(pool!.query("UPDATE members SET role = 'leader' WHERE id = $1", [id("Olivia")])).rejects.toThrow("A clan needs an owner");
    expect(await status("olivia", "DELETE", clan)).toBe(200);
  });

  it("shuts a removed leader out of everything at once", async () => {
    const { clan, id } = await setUp();
    expect(await status("liam", "GET", `${clan}/resources`)).toBe(200);
    expect(await status("olivia", "DELETE", `${clan}/members/${id("liam")}`)).toBe(200);
    for (const path of ["", "/resources", "/resources/me", "/invites", `/wars/${WAR}`, `/wars/${WAR}/plans`]) expect(await status("liam", "GET", clan + path)).toBe(404);
    expect(await status("liam", "PUT", `${clan}/resources/me`, {})).toBe(404);
  });

  it("saves a member's own numbers and shows them to leaders", async () => {
    const { clan, id } = await setUp();
    expect(await status("maya", "PUT", `${clan}/resources/me`, { winders: 2_500, eggs: { mythic: 2 }, slots: [{ rarity: "epic", hoursLeft: 1.5 }] })).toBe(200);
    expect((await call("maya", "GET", `${clan}/resources/me`)).body).toMatchObject({ data: { winders: 2_500, eggs: { mythic: 2, common: null }, tickets: null, keys: 8 }, reportedBy: null });
    for (const leader of ["olivia", "liam"]) {
      const { body } = await call<MemberResources[]>(leader, "GET", `${clan}/resources`);
      expect(body).toHaveLength(3);
      expect(body.find((r) => r.memberId === id("maya"))?.data.winders).toBe(2_500);
      expect(body.find((r) => r.memberId === id("liam"))?.updatedAt).toBeNull();
    }
  });

  it("lets a leader fill in for someone, and says who did", async () => {
    const { clan, id } = await setUp();
    expect(await status("liam", "PUT", `${clan}/resources/${id("maya")}`, { tickets: 900, notes: "Told me on Discord" })).toBe(200);
    expect((await call("maya", "GET", `${clan}/resources/me`)).body).toMatchObject({ data: { tickets: 900 }, reportedBy: "liam" });
    // Once the member saves it themselves, it's theirs again.
    await call("maya", "PUT", `${clan}/resources/me`, { tickets: 800 });
    const all = (await call<MemberResources[]>("olivia", "GET", `${clan}/resources`)).body;
    expect(all.find((r) => r.memberId === id("maya"))).toMatchObject({ data: { tickets: 800, notes: "" }, reportedBy: null });
    // A member of another clan is out of reach.
    const other = (await call<{ id: string }>("stranger", "POST", "/clans", { name: "Others", playerName: "S" })).body;
    expect(await status("stranger", "PUT", `/clans/${other.id}/resources/${id("maya")}`, { tickets: 1 })).toBe(404);
  });

  it("holds a place for players who aren't on the site, and hands it over when they join", async () => {
    const { clan, invite, id } = await setUp();
    expect(await status("liam", "POST", `${clan}/members`, { names: ["Rook", "rook", "Maya", "Finch"] })).toBe(201);
    const before = (await call<ClanDetail>("liam", "GET", clan)).body.members;
    expect(before.filter((m) => !m.onSite).map((m) => m.name).sort()).toEqual(["Finch", "Rook"]);
    const rook = before.find((m) => m.name === "Rook")!.id;
    await call("liam", "PUT", `${clan}/resources/${rook}`, { winders: 700 });
    expect(await status("olivia", "PATCH", `${clan}/members/${rook}`, { role: "leader" })).toBe(409);
    expect(await status("olivia", "POST", `${clan}/members/${rook}/owner`)).toBe(409);

    expect(await status("extra1", "POST", `/invites/${invite.code}/join`, { playerName: "ROOK" })).toBe(200);
    expect((await call("extra1", "GET", clan)).body).toMatchObject({ memberId: rook, role: "member" });
    expect((await call("extra1", "GET", `${clan}/resources/me`)).body).toMatchObject({ data: { winders: 700 }, reportedBy: "liam" });
    // The name of someone who is here already can't be taken over.
    await call("extra2", "POST", `/invites/${invite.code}/join`, { playerName: "maya" });
    expect((await call<ClanDetail>("extra2", "GET", clan)).body.memberId).not.toBe(id("maya"));
    expect(await status("liam", "POST", `${clan}/members`, { names: Array.from({ length: 48 }, (_, i) => `P${i}`) })).toBe(409);
  });

  it("refuses numbers that make no sense", async () => {
    const { clan } = await setUp();
    for (const bad of [{ winders: -1 }, { winders: 1.5 }, { winders: "9" }, { forgeLevel: 51 }, { tech: { extraEgg: 51 } }, { windersPerMount: 51 }, { ticketsPer5: 0 }, { skills: { rare: { copies: 9 } } }, { ownedSkills: { meat: { level: 101 } } }, { ownedSkills: { meat: { copies: -1 } } }, { notes: "x".repeat(501) }, { slotCount: 2, slots: Array(3).fill({ rarity: "epic", hoursLeft: 0 }) }])
      expect(await status("maya", "PUT", `${clan}/resources/me`, bad)).toBe(400);
  });

  it("closes an invite when it expires or is turned off", async () => {
    const { clan, invite } = await setUp();
    const second = (await call<Invite>("liam", "POST", `${clan}/invites`, { days: 1 })).body;
    expect(await status("liam", "DELETE", `${clan}/invites/${second.id}`)).toBe(200);
    expect(await status("stranger", "POST", `/invites/${second.code}/join`, { playerName: "S" })).toBe(404);
    now = new Date(NOW.getTime() + 8 * 86_400_000);
    expect(await status("stranger", "GET", `/invites/${invite.code}`)).toBe(404);
    expect(await status("stranger", "POST", `/invites/${invite.code}/join`, { playerName: "S" })).toBe(404);
  });

  it("can't turn off another clan's invite", async () => {
    const { invite } = await setUp();
    const other = (await call<{ id: string }>("stranger", "POST", "/clans", { name: "Others", playerName: "S" })).body;
    await call("stranger", "DELETE", `/clans/${other.id}/invites/${invite.id}`);
    expect(await status(null, "GET", `/invites/${invite.code}`)).toBe(200);
  });

  it("stops at 50 members, and joining twice changes nothing", async () => {
    const { clan, invite } = await setUp();
    expect(await status("maya", "POST", `/invites/${invite.code}/join`, { playerName: "Again" })).toBe(200);
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => status(`extra${i}`, "POST", `/invites/${invite.code}/join`, { playerName: `E${i}` })));
    expect(results.filter((s) => s === 200)).toHaveLength(47);
    expect(results.filter((s) => s === 409)).toHaveLength(3);
    expect((await call<ClanDetail>("olivia", "GET", clan)).body.members).toHaveLength(50);
  });

  it("keeps the war's scores, for leaders to write and all to read", async () => {
    const { clan } = await setUp();
    expect(await status("liam", "PUT", `${clan}/wars/${WAR}`, { opponent: "Ashfall", days: { 2: { ours: 5, theirs: 9 } } })).toBe(200);
    expect((await call("maya", "GET", `${clan}/wars/${WAR}`)).body).toMatchObject({ start: WAR, opponent: "Ashfall", days: { 2: { ours: 5, theirs: 9 } } });
    expect(await status("liam", "PUT", `${clan}/wars/2026-12-23`, {})).toBe(400);
  });

  it("works out call-ups on the server, and shows a member only their own", async () => {
    const { clan, id } = await setUp();
    await call("maya", "PUT", `${clan}/resources/me`, { winders: 500, mounts: { rare: 5 }, keys: 0 });
    await call("liam", "PUT", `${clan}/resources/me`, { winders: 100, keys: 0 });
    const spendAt = new Date("2026-12-23T23:30:00Z").toISOString();
    expect(await status("liam", "PUT", `${clan}/wars/${WAR}/plans/2`, { spendAt, theirReserve: 7, memberIds: [id("maya"), id("liam")], note: "Quiet until 5:30" })).toBe(200);

    const full = (await call<Plan[]>("olivia", "GET", `${clan}/wars/${WAR}/plans`)).body;
    expect(full[0].callUps.map((c) => c.total).sort((a, b) => a - b)).toEqual([2 * 1_200, 10 * 1_200 + 5 * 600]);
    expect(full[0].theirReserve).toBe(7);

    const mine = (await call<Plan[]>("maya", "GET", `${clan}/wars/${WAR}/plans`)).body;
    expect(mine[0].callUps.map((c) => c.memberId)).toEqual([id("maya")]);
    expect(mine[0]).toMatchObject({ note: "Quiet until 5:30", theirReserve: 0 });
    expect((await call<Plan[]>("olivia", "GET", `${clan}/wars/2026-12-15/plans`)).body).toEqual([]);

    // The same winders can't be promised to Day 4 as well.
    const day4 = new Date("2026-12-25T23:30:00Z").toISOString();
    await call("liam", "PUT", `${clan}/wars/${WAR}/plans/4`, { spendAt: day4, memberIds: [id("maya")] });
    const both = (await call<Plan[]>("olivia", "GET", `${clan}/wars/${WAR}/plans`)).body;
    expect(both.find((p) => p.day === 4)?.callUps[0].total).toBe(0);

    expect(await status("liam", "DELETE", `${clan}/wars/${WAR}/plans/2`)).toBe(200);
    expect(await status("liam", "PUT", `${clan}/wars/${WAR}/plans/6`, { spendAt, memberIds: [id("maya")] })).toBe(400);
    expect(await status("liam", "PUT", `${clan}/wars/${WAR}/plans/2`, { spendAt, memberIds: [crypto.randomUUID()] })).toBe(400);
  });

  it("applies the clan's tech to call-ups", async () => {
    const { clan, id } = await setUp();
    expect(await status("liam", "PATCH", clan, { tech: { actions: { mountMerge: 10 }, days: { 2: 10 } } })).toBe(200);
    await call("maya", "PUT", `${clan}/resources/me`, { mounts: { common: 10 }, keys: 0 });
    await call("liam", "PUT", `${clan}/wars/${WAR}/plans/2`, { spendAt: "2026-12-23T23:30:00Z", memberIds: [id("maya")] });
    expect((await call<Plan[]>("liam", "GET", `${clan}/wars/${WAR}/plans`)).body[0].callUps[0].total).toBe(10_800);
  });

  it("deletes a clan with everything in it", async () => {
    const { clan, invite } = await setUp();
    expect(await status("olivia", "DELETE", clan)).toBe(200);
    expect(await status("olivia", "GET", clan)).toBe(404);
    expect(await status(null, "GET", `/invites/${invite.code}`)).toBe(404);
  });

  it("keeps the clan's server, which leaders can change", async () => {
    const { clan, invite } = await setUp();
    const server = async () => (await call<ClanDetail>("maya", "GET", clan)).body.server;
    expect(await server()).toBeNull();
    expect(await status("maya", "PATCH", clan, { server: 61 })).toBe(403);
    expect(await status("liam", "PATCH", clan, { server: 61 })).toBe(200);
    expect(await server()).toBe(61);
    // Saving something else leaves it alone.
    expect(await status("olivia", "PATCH", clan, { tag: "NEW" })).toBe(200);
    expect(await server()).toBe(61);
    expect((await call(null, "GET", `/invites/${invite.code}`)).body).toMatchObject({ server: 61 });
    for (const wrong of [0, 1.5, 10_000, "61"]) expect(await status("liam", "PATCH", clan, { server: wrong })).toBe(400);
    expect(await status("liam", "PATCH", clan, { server: null })).toBe(200);
    expect(await server()).toBeNull();
    const { id } = (await call<{ id: string }>("olivia", "POST", "/clans", { name: "Second", server: 7, playerName: "Olivia" })).body;
    expect((await call("olivia", "GET", "/me")).body).toMatchObject({ clans: [{ server: null }, { id, server: 7 }] });
  });

  it("remembers which guides someone has seen, on their account", async () => {
    await setUp();
    const guides = async (who: string) => (await call<{ guides: string[] }>(who, "GET", "/me")).body.guides;
    expect(await guides("liam")).toEqual([]);
    for (let i = 0; i < 2; i++) expect(await status("liam", "PUT", "/me/guides/war-leader")).toBe(200);
    expect(await status("liam", "PUT", "/me/guides/resources")).toBe(200);
    expect((await guides("liam")).sort()).toEqual(["resources", "war-leader"]);
    expect(await guides("maya")).toEqual([]);
    expect(await status("liam", "PUT", "/me/guides/anything")).toBe(404);
    expect((await app.request("/api/me/guides/resources", { method: "PUT" })).status).toBe(401);
    expect((await (await app.request("/api/me")).json()).guides).toEqual([]);
  });

  describe("with the game connected", () => {
    let step: () => Promise<number>;
    const names = ["Olivia", "liam", "Quill", "Orrin", "Orrin"];
    beforeEach(async () => {
      const games = memoryGameStore(() => now, () => ({ clans: [SAMPLE_CLAN], players: [], lineups: [] }));
      const lookup = createLookup({ store: { ...games, permit: async () => ({ ok: true }) }, connector: sampleConnector(names, 0, () => now), now: () => now });
      step = lookup.step;
      app = createApp({ store: await makeStore(), now: () => now, lookup, getUser });
    });
    const settle = async () => {
      for (let i = 0; i < 20; i++) await step();
    };
    async function tied() {
      const all = await setUp();
      expect(await status("liam", "PUT", `${all.clan}/game`, { id: `https://source.test/live/clan.html#k=${SAMPLE_CLAN}` })).toBe(200);
      expect((await call("liam", "GET", `${all.clan}/game`)).body).toMatchObject({ on: true, id: SAMPLE_CLAN, clan: null, updating: true });
      await settle();
      const view = async () => (await call<GameClanView>("olivia", "GET", `${all.clan}/game`)).body;
      return { ...all, view };
    }

    it("shows a clan's roster to its leaders, and suggests who is who", async () => {
      const { clan, id, view } = await tied();
      expect(await status("maya", "GET", `${clan}/game`)).toBe(403);
      expect(await status("maya", "PUT", `${clan}/game`, { id: "0".repeat(16) })).toBe(403);
      for (const id of ["", "Guild:ABCDEFGHJK", "https://source.test/", `${SAMPLE_CLAN}0`]) expect(await status("liam", "PUT", `${clan}/game`, { id })).toBe(400);
      expect(await status("stranger", "GET", `${clan}/game`)).toBe(404);
      const { clan: game, players, updating, buildsLeft } = await view();
      expect(game).toMatchObject({ name: "Emberwake", techPercent: 41.3, readAt: NOW.toISOString(), asOf: "2026-12-23T16:00:00.000Z" });
      expect({ updating, buildsLeft }).toEqual({ updating: false, buildsLeft: 0 });
      expect(players.map((p) => [p.name, p.memberId, p.sameName])).toEqual([
        ["Olivia", null, id("Olivia")], ["liam", null, id("liam")], ["Quill", null, null], ["Orrin", null, null], ["Orrin", null, null],
      ]);
      // Builds are read only for players who are tied to someone here.
      expect(players.every((p) => p.build === null)).toBe(true);
    });
    it("fills in the clan's server, but never over one that was given", async () => {
      const { clan, view } = await tied();
      const server = async () => (await call<ClanDetail>("olivia", "GET", clan)).body.server;
      expect((await view()).clan?.server).toBe(12);
      expect(await server()).toBe(12);
      await call("liam", "PATCH", clan, { server: 40 });
      await view();
      expect(await server()).toBe(40);
    });
    it("matches members, adds the rest, and never adds anyone twice", async () => {
      const { clan, id, view } = await tied();
      const [olivia, liam, ...rest] = (await view()).players;
      const input = { match: [{ playerId: olivia!.id, memberId: id("Olivia") }, { playerId: liam!.id, memberId: id("liam") }], add: rest.map((p) => p.id) };
      expect(await status("maya", "POST", `${clan}/game/match`, input)).toBe(403);
      for (let i = 0; i < 2; i++) expect(await status("liam", "POST", `${clan}/game/match`, input)).toBe(200);
      expect(await view()).toMatchObject({ buildsLeft: 5 });
      await settle();
      const { players } = await view();
      expect(players.every((p) => p.memberId && p.build)).toBe(true);
      expect(players[0]!.build).toMatchObject({ forgeLevel: 28, asOf: "2026-12-23T16:00:00.000Z" });
      expect((await call<ClanDetail>("olivia", "GET", clan)).body.members.map((m) => m.name).sort()).toEqual(["Olivia", "Orrin", "Orrin", "Quill", "liam", "maya"]);
    });
    it("shows members their own build only, and changes nothing they saved", async () => {
      const { clan, id } = await tied();
      await call("maya", "PUT", `${clan}/resources/me`, { forgeLevel: 3 });
      const { choices } = (await call<GamePlayerView>("maya", "GET", `${clan}/game/members/me`)).body;
      expect(choices.map((p) => p.name)).toEqual(names);
      expect(await status("maya", "PUT", `${clan}/game/members/me`, { id: samplePlayer(3) })).toBe(200);
      expect((await call("maya", "GET", `${clan}/game/members/me`)).body).toMatchObject({ build: null, updating: true, choices: [] });
      await settle();
      expect((await call("maya", "GET", `${clan}/game/members/me`)).body).toMatchObject({ on: true, id: samplePlayer(3), build: { name: "Quill", forgeLevel: 26 } });
      expect((await call("maya", "GET", `${clan}/resources/me`)).body).toMatchObject({ data: { forgeLevel: 3 } });
      expect(await status("maya", "GET", `${clan}/game/members/${id("liam")}`)).toBe(403);
      expect(await status("maya", "PUT", `${clan}/game/members/${id("liam")}`, { id: samplePlayer(1) })).toBe(403);
      expect(await status("liam", "PUT", `${clan}/game/members/me`, { id: samplePlayer(3) })).toBe(409);
      expect(await status("liam", "PUT", `${clan}/game/members/me`, { id: samplePlayer(99) })).toBe(409);
      expect(await status("maya", "PUT", `${clan}/game/members/me`, { id: "no spaces" })).toBe(400);
    });
    it("forgets the matches when a clan is untied, and one person can only try so many clans", async () => {
      const { clan, id, view } = await tied();
      await call("olivia", "POST", `${clan}/game/match`, { match: [{ playerId: samplePlayer(1), memberId: id("Olivia") }] });
      expect(await status("olivia", "PUT", `${clan}/game`, { id: null })).toBe(200);
      expect(await view()).toMatchObject({ on: true, id: null, players: [] });
      expect((await call("olivia", "GET", `${clan}/game/members/me`)).body).toMatchObject({ id: null, choices: [] });
      const tries = [];
      for (let i = 1; i <= 11; i++) tries.push(await status("olivia", "PUT", `${clan}/game`, { id: String(i).padStart(16, "0") }));
      expect(tries).toEqual([...Array(10).fill(200), 409]);
    });
  });
  describe("with a clan to face", () => {
    let step: () => Promise<number>;
    let clan: string;
    const battle = async (who = "maya", start = WAR) => (await call<BattleView>(who, "GET", `${clan}/wars/${start}/battle`)).body;
    const link = (who: string, id: string | null, start = WAR) => status(who, "PUT", `${clan}/wars/${start}/battle`, { id });
    const settle = async () => { for (let i = 0; i < 10; i++) await step(); };
    beforeEach(async () => {
      const store = await makeStore();
      const lookup = createLookup({ store: { ...memoryGameStore(() => now, () => ({ clans: [], players: [], lineups: [] })), permit: async () => ({ ok: true }) }, connector: sampleConnector(["Olivia", "Rook", "Quill"], 0, () => now), now: () => now });
      step = lookup.step;
      app = createApp({ store, now: () => now, lookup, getUser });
      ({ clan } = await setUp());
    });
    it("predicts the brawl from both clans, for everyone in the clan", async () => {
      expect(await battle()).toMatchObject({ on: true, id: null, needsOurs: true, odds: null });
      expect(await link("maya", SAMPLE_RIVAL)).toBe(403);
      expect(await link("liam", "nonsense")).toBe(400);
      expect(await link("liam", `https://source.test/live/clan.html#k=${SAMPLE_RIVAL}`)).toBe(200);
      expect(await battle()).toMatchObject({ id: SAMPLE_RIVAL, needsOurs: true, updating: true, odds: null });
      await settle();
      expect(await battle()).toMatchObject({ needsOurs: true, theirs: { name: "Grimhollow", members: 11, war: { damage: 24, health: 22 } }, ours: null, odds: null });
      expect((await call("maya", "GET", `${clan}/wars/${WAR}`)).body).toMatchObject({ opponent: "Grimhollow" });
      await call("olivia", "PUT", `${clan}/game`, { id: SAMPLE_CLAN });
      await battle();
      await settle();
      const { ours, odds, updating } = await battle();
      expect(updating).toBe(false);
      expect(ours).toMatchObject({ name: "Emberwake", unseen: 0, strongest: { name: "Olivia" } });
      expect(odds!.win + odds!.lose).toBeLessThanOrEqual(1);
      expect((await battle("olivia")).odds).toEqual(odds);
      expect(await status("stranger", "GET", `${clan}/wars/${WAR}/battle`)).toBe(404);
      expect(await link("liam", SAMPLE_CLAN)).toBe(400);
    });
    it("keeps the link to one war, and through a change of the scores", async () => {
      await link("liam", SAMPLE_RIVAL);
      await call("liam", "PUT", `${clan}/wars/${WAR}`, { opponent: "Ashfall", days: {} });
      await settle();
      expect((await battle()).id).toBe(SAMPLE_RIVAL);
      expect((await call("maya", "GET", `${clan}/wars/${WAR}`)).body).toMatchObject({ opponent: "Ashfall" });
      const next = new Date(Date.parse(WAR) + 7 * 86_400_000).toISOString().slice(0, 10);
      expect((await battle("maya", next)).id).toBeNull();
      expect(await link("liam", null)).toBe(200);
      expect(await battle()).toMatchObject({ id: null, odds: null });
      const old = new Date(Date.parse(WAR) - 14 * 86_400_000).toISOString().slice(0, 10);
      expect(await link("liam", SAMPLE_RIVAL, old)).toBe(409);
    });
  });

  it("has nothing about the game while the site isn't connected", async () => {
    const { clan } = await setUp();
    expect((await call("olivia", "GET", `${clan}/game`)).body).toMatchObject({ on: false });
    expect(await status("olivia", "PUT", `${clan}/game`, { id: SAMPLE_CLAN })).toBe(404);
    expect(await status("olivia", "PUT", `${clan}/game/members/me`, { id: samplePlayer(1) })).toBe(404);
  });
});
