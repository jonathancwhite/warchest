import type { Role } from "../shared/api.js";
import { WAR_OVER_MS, type Ties } from "./game/gameStore.js";
import type { ClanRow, InviteRow, MemberRow, PlanRow, ResourceRow, Store, WarRow } from "./store.js";

const id = () => crypto.randomUUID();
const copy = <T>(value: T): T => structuredClone(value);

/** Keeps everything in memory. For the demo and for quick tests, never for real clans. */
export function memoryStore(clock: () => Date = () => new Date()): Store & { gameTies(): Ties } {
  const clans = new Map<string, ClanRow>();
  const members = new Map<string, MemberRow>();
  const invites = new Map<string, InviteRow>();
  const resources = new Map<string, ResourceRow>();
  const wars = new Map<string, WarRow>();
  const guides = new Map<string, Set<string>>();
  const plans = new Map<string, PlanRow>();
  const inClan = (clanId: string) =>
    [...members.values()].filter((m) => m.clanId === clanId).sort((a, b) => +a.joinedAt - +b.joinedAt);

  return {
    async createClan({ name, tag, server, userId, playerName }) {
      const clan: ClanRow = { id: id(), name, tag, server, tech: { actions: {}, days: {} }, gameId: null };
      clans.set(clan.id, clan);
      const m: MemberRow = { id: id(), clanId: clan.id, userId, name: playerName, role: "owner", joinedAt: clock(), gameId: null };
      members.set(m.id, m);
      return copy(clan);
    },
    async clan(clanId) {
      return copy(clans.get(clanId) ?? null);
    },
    async updateClan(clanId, patch) {
      const clan = clans.get(clanId);
      if (clan) Object.assign(clan, Object.fromEntries(Object.entries(copy(patch)).filter(([, value]) => value !== undefined)));
    },
    async fillServer(clanId, server) {
      const clan = clans.get(clanId);
      if (clan) clan.server ??= server;
    },
    async deleteClan(clanId) {
      clans.delete(clanId);
      for (const m of inClan(clanId)) {
        members.delete(m.id);
        resources.delete(m.id);
      }
      for (const i of invites.values()) if (i.clanId === clanId) invites.delete(i.id);
      for (const map of [wars, plans]) for (const key of map.keys()) if (key.startsWith(clanId)) map.delete(key);
    },
    async guidesSeen(userId) {
      return [...(guides.get(userId) ?? [])];
    },
    async sawGuide(userId, guide) {
      guides.set(userId, (guides.get(userId) ?? new Set()).add(guide));
    },
    async clansFor(userId) {
      return [...members.values()]
        .filter((m) => m.userId === userId)
        .map((m) => ({ clan: copy(clans.get(m.clanId)!), role: m.role, members: inClan(m.clanId).length }));
    },
    async members(clanId) {
      return copy(inClan(clanId));
    },
    async memberByUser(clanId, userId) {
      return copy(inClan(clanId).find((m) => m.userId === userId) ?? null);
    },
    async addPlayers(clanId, names, max) {
      const taken = new Set(inClan(clanId).map((m) => m.name.toLowerCase()));
      const fresh = names.filter((name) => !taken.has(name.toLowerCase()) && taken.add(name.toLowerCase()));
      if (inClan(clanId).length + fresh.length > max) return "full";
      for (const name of fresh) {
        const m: MemberRow = { id: id(), clanId, userId: null, name, role: "member", joinedAt: clock(), gameId: null };
        members.set(m.id, m);
      }
      return "ok";
    },
    async join(invite, userId, playerName, max) {
      const live = invites.get(invite.id);
      if (!live) return "gone";
      const waiting = inClan(invite.clanId).find((m) => m.userId === null && m.name.toLowerCase() === playerName.toLowerCase());
      if (waiting) {
        waiting.userId = userId;
        live.uses += 1;
        return "ok";
      }
      if (inClan(invite.clanId).length >= max) return "full";
      const m: MemberRow = { id: id(), clanId: invite.clanId, userId, name: playerName, role: "member", joinedAt: clock(), gameId: null };
      members.set(m.id, m);
      live.uses += 1;
      return "ok";
    },
    async updateMember(memberId, patch) {
      const m = members.get(memberId);
      if (!m || (patch.role && m.role === "owner")) return false;
      Object.assign(m, patch);
      return true;
    },
    async removeMember(memberId, roles) {
      const m = members.get(memberId);
      if (!m || !(roles as Role[]).includes(m.role)) return false;
      members.delete(memberId);
      resources.delete(memberId);
      return true;
    },
    async transferOwner(clanId, fromId, toId) {
      const from = members.get(fromId);
      const to = members.get(toId);
      if (from?.clanId !== clanId || from.role !== "owner" || to?.clanId !== clanId || to.userId === null) return false;
      from.role = "leader";
      to.role = "owner";
      return true;
    },
    async linkClan(clanId, gameId) {
      clans.get(clanId)!.gameId = gameId;
      if (gameId === null) for (const m of inClan(clanId)) m.gameId = null;
    },
    async sawGame() {},
    async linkMember(clanId, memberId, gameId) {
      if (gameId !== null && inClan(clanId).some((m) => m.gameId === gameId && m.id !== memberId)) return false;
      const m = members.get(memberId);
      if (m?.clanId === clanId) m.gameId = gameId;
      return true;
    },
    async addFromGame(clanId, players, max) {
      const tied = new Set(inClan(clanId).map((m) => m.gameId));
      const fresh = players.filter((p) => !tied.has(p.gameId));
      if (inClan(clanId).length + fresh.length > max) return "full";
      for (const { gameId, name } of fresh) {
        const m: MemberRow = { id: id(), clanId, userId: null, name, role: "member", joinedAt: clock(), gameId };
        members.set(m.id, m);
      }
      return "ok";
    },
    gameTies: () => ({
      clans: [...clans.values()].flatMap((c) => c.gameId ?? []),
      players: [...members.values()].flatMap((m) => m.gameId ?? []),
      lineups: [...wars].flatMap(([key, war]) => (war.opponentGameId && Date.parse(war.start) > +clock() - WAR_OVER_MS ? [war.opponentGameId, clans.get(key.split("/")[0]!)?.gameId ?? []].flat() : [])),
    }),

    async resources(clanId) {
      return copy(inClan(clanId).flatMap((m) => resources.get(m.id) ?? []));
    },
    async resourcesFor(memberId) {
      return copy(resources.get(memberId) ?? null);
    },
    async saveResources(memberId, data, by) {
      const updatedAt = clock();
      resources.set(memberId, { memberId, data: copy(data), updatedAt, updatedBy: by });
      return updatedAt;
    },
    async invites(clanId) {
      return copy([...invites.values()].filter((i) => i.clanId === clanId).sort((a, b) => +b.createdAt - +a.createdAt));
    },
    async inviteByCode(code) {
      return copy([...invites.values()].find((i) => i.code === code) ?? null);
    },
    async createInvite({ clanId, code, expiresAt }) {
      const invite: InviteRow = { id: id(), clanId, code, createdAt: clock(), expiresAt, uses: 0 };
      invites.set(invite.id, invite);
      return copy(invite);
    },
    async deleteInvite(clanId, inviteId) {
      if (invites.get(inviteId)?.clanId === clanId) invites.delete(inviteId);
    },
    async war(clanId, start) {
      return copy(wars.get(`${clanId}/${start}`) ?? null);
    },
    async saveWar(clanId, war) {
      const key = `${clanId}/${war.start}`;
      wars.set(key, { ...copy(war), opponentGameId: wars.get(key)?.opponentGameId ?? null, updatedAt: clock() });
    },
    async linkOpponent(clanId, start, gameId) {
      const key = `${clanId}/${start}`;
      const war = wars.get(key) ?? { start, opponent: "", opponentGameId: null, days: {}, updatedAt: clock() };
      wars.set(key, { ...war, opponent: gameId === null ? war.opponent : "", opponentGameId: gameId });
    },
    async nameOpponent(clanId, start, name) {
      const war = wars.get(`${clanId}/${start}`);
      if (war) war.opponent ||= name;
    },
    async plans(clanId, start) {
      return copy([...plans].filter(([key]) => key.startsWith(`${clanId}/${start}/`)).map(([, plan]) => plan).sort((a, b) => a.day - b.day));
    },
    async savePlan(clanId, start, plan) {
      plans.set(`${clanId}/${start}/${plan.day}`, { ...copy(plan), updatedAt: clock() });
    },
    async deletePlan(clanId, start, day) {
      plans.delete(`${clanId}/${start}/${day}`);
    },
  };
}
