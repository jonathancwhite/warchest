import type { CallUp, DayScore, Plan, Role } from "../shared/api.js";
import type { ResourceDay, WarDay } from "../shared/war/data.js";
import type { ClanTech } from "../shared/war/engine.js";

export interface ClanRow {
  id: string;
  name: string;
  tag: string;
  server: number | null;
  tech: ClanTech;
  /** The key of the clan's record on forgemaster.pro, once a leader ties them together. */
  gameId: string | null;
}
export interface MemberRow {
  id: string;
  clanId: string;
  /** Null for a player without an account here yet. */
  userId: string | null;
  name: string;
  role: Role;
  joinedAt: Date;
  /** The key of the player's record on forgemaster.pro. */
  gameId: string | null;
}
export interface InviteRow {
  id: string;
  clanId: string;
  code: string;
  createdAt: Date;
  expiresAt: Date;
  uses: number;
}
export interface ResourceRow {
  memberId: string;
  data: unknown;
  updatedAt: Date;
  /** The member who filled it in. */
  updatedBy: string | null;
}
export interface WarRow {
  start: string;
  opponent: string;
  /** The key of the clan you face on forgemaster.pro. Each war has its own. */
  opponentGameId: string | null;
  days: Partial<Record<WarDay, DayScore>>;
  updatedAt: Date;
}
export type PlanRow = Omit<Plan, "spendAt" | "updatedAt"> & { spendAt: Date; updatedAt: Date; callUps: CallUp[] };

/** Everything the app keeps. Postgres in production, plain memory in the demo and in quick tests. */
export interface Store {
  createClan(input: { name: string; tag: string; server: number | null; userId: string; playerName: string }): Promise<ClanRow>;
  clan(id: string): Promise<ClanRow | null>;
  updateClan(id: string, patch: Partial<Pick<ClanRow, "name" | "tag" | "server" | "tech">>): Promise<void>;
  /** Fills in the server where nobody has given one. */
  fillServer(id: string, server: number): Promise<void>;
  deleteClan(id: string): Promise<void>;
  guidesSeen(userId: string): Promise<string[]>;
  sawGuide(userId: string, guide: string): Promise<void>;
  clansFor(userId: string): Promise<{ clan: ClanRow; role: Role; members: number }[]>;

  members(clanId: string): Promise<MemberRow[]>;
  memberByUser(clanId: string, userId: string): Promise<MemberRow | null>;
  /** Adds players who have no account yet. Names already in the clan are skipped. Adds nobody when they don't all fit. */
  addPlayers(clanId: string, names: string[], max: number): Promise<"ok" | "full">;
  /**
   * Uses the invite and adds the member in one step. Someone joining under the name of a player
   * a leader added takes over that row. Fails when the clan is full or the invite is gone.
   */
  join(invite: InviteRow, userId: string, playerName: string, max: number): Promise<"ok" | "full" | "gone">;
  /** False when nothing was changed: they are gone, or their role isn't one this may touch. */
  updateMember(id: string, patch: { name?: string; role?: Role }): Promise<boolean>;
  removeMember(id: string, roles: Exclude<Role, "owner">[]): Promise<boolean>;
  /** The old owner becomes a leader, in the same step. False when either of them changed in the meantime. */
  transferOwner(clanId: string, fromId: string, toId: string): Promise<boolean>;

  /** Ties a clan to its record, or unties it and its members. */
  linkClan(id: string, gameId: string | null): Promise<void>;
  /** Notes that someone looked at the clan's game data, so it is kept up to date. */
  sawGame(clanId: string): Promise<void>;
  /** False when another member of the clan has this player. */
  linkMember(clanId: string, memberId: string, gameId: string | null): Promise<boolean>;
  /** Adds players from the game who aren't in the clan here. Ids already tied to someone are skipped. */
  addFromGame(clanId: string, players: { gameId: string; name: string }[], max: number): Promise<"ok" | "full">;

  resources(clanId: string): Promise<ResourceRow[]>;
  resourcesFor(memberId: string): Promise<ResourceRow | null>;
  saveResources(memberId: string, data: unknown, by: string): Promise<Date>;

  invites(clanId: string): Promise<InviteRow[]>;
  inviteByCode(code: string): Promise<InviteRow | null>;
  createInvite(input: { clanId: string; code: string; createdBy: string; expiresAt: Date }): Promise<InviteRow>;
  deleteInvite(clanId: string, id: string): Promise<void>;

  war(clanId: string, start: string): Promise<WarRow | null>;
  /** Scores and the rival's name. Leaves the link to their clan alone. */
  saveWar(clanId: string, war: Omit<WarRow, "updatedAt" | "opponentGameId">): Promise<void>;
  /** Links the clan you face in this war. A new one clears the old name, so theirs can fill in. */
  linkOpponent(clanId: string, start: string, gameId: string | null): Promise<void>;
  /** Fills in the rival's name where nobody has given one. */
  nameOpponent(clanId: string, start: string, name: string): Promise<void>;

  plans(clanId: string, start: string): Promise<PlanRow[]>;
  savePlan(clanId: string, start: string, plan: Omit<PlanRow, "updatedAt">, by: string): Promise<void>;
  deletePlan(clanId: string, start: string, day: ResourceDay): Promise<void>;
}
