import { z } from "zod";
import type { BrawlOdds } from "./war/brawl.js";
import { ACTION_KEYS, RARITIES, SKILLS, WAR_DAYS, type ActionKey, type Rarity, type ResourceDay, type SkillKey, type WarDay } from "./war/data.js";
import type { ClanTech } from "./war/engine.js";
import { RESOURCE_GROUP_KEYS, type ResourceGroup, type Resources } from "./war/resources.js";

export type Role = "owner" | "leader" | "member";
export const isLeader = (role: Role) => role !== "member";

export interface Me {
  user: { id: string; name: string; email: string } | null;
  clans: { id: string; name: string; tag: string; server: number | null; role: Role; members: number }[];
  /** Page guides this person has been through. */
  guides: string[];
}
/** One for each page. Leaders see more on some pages, so those have two. */
export const GUIDE_KEYS = ["war-leader", "war-member", "resources", "fill-in", "snipe", "members-leader", "members-member", "clan-leader", "clan-member"] as const;
export type GuideKey = (typeof GUIDE_KEYS)[number];

export interface Member {
  id: string;
  name: string;
  role: Role;
  joinedAt: string;
  /** False for a player a leader added who has no account here yet. */
  onSite: boolean;
}

export interface ClanDetail {
  id: string;
  name: string;
  tag: string;
  /** The game server the clan plays on. Null until someone says. */
  server: number | null;
  role: Role;
  /** The signed-in person's own member id in this clan. */
  memberId: string;
  tech: ClanTech;
  members: Member[];
}

export interface Saved<T> {
  data: T;
  updatedAt: string | null;
}
export type MemberResources = Saved<Resources> & {
  memberId: string;
  /** Who filled it in, when that was somebody else. */
  reportedBy: string | null;
};

export interface Invite {
  id: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  uses: number;
}
export interface InvitePreview {
  clanId: string;
  clanName: string;
  tag: string;
  server: number | null;
  members: number;
  /** Set when the signed-in person is in the clan already. */
  joined: boolean;
}

export interface DayScore {
  ours: number;
  theirs: number;
}
export interface War {
  start: string;
  opponent: string;
  days: Partial<Record<WarDay, DayScore>>;
  updatedAt: string | null;
}

/* From forgemaster.pro, when the site is connected to it. Saved copies with their age, never what a member typed. */

/** `asOf` is when the source read it from the game, `readAt` when we copied it. */
interface Ages {
  asOf: string | null;
  readAt: string;
}

export interface GameBuild extends Ages {
  name: string;
  forgeLevel: number | null;
  /** Equipped skills only. */
  skills: { key: SkillKey | null; name: string; level: number }[];
}
export interface GamePlayerRow {
  id: string;
  name: string;
  role: string | null;
  power: number | null;
  /** Only read for players tied to a member here. */
  build: GameBuild | null;
  /** The source has nothing on this player, or they hide there. */
  hidden: boolean;
  /** The member here who is this player. */
  memberId: string | null;
  /** The one member here with the same name, not tied to anyone yet. */
  sameName: string | null;
}
export interface GameClanView {
  /** False when this site isn't connected to the game. Then nothing about it shows. */
  on: boolean;
  id: string | null;
  /** Null until the first read is in, or when the source has no such clan. */
  clan: ({ name: string; techPercent: number | null; server: number | null } & Ages) | null;
  missing: boolean;
  updating: boolean;
  /** forgemaster.pro isn't answering, so updates wait. */
  stuck: boolean;
  buildsLeft: number;
  players: GamePlayerRow[];
  /** Members tied to a player who isn't in the clan in the game any more. */
  gone: string[];
}
export interface GamePlayerView {
  on: boolean;
  id: string | null;
  build: GameBuild | null;
  missing: boolean;
  updating: boolean;
  stuck: boolean;
  /** Who they could be: players in the clan nobody here is tied to. Empty once they are tied. */
  choices: { id: string; name: string }[];
}

/** One clan in the brawl, as forgemaster.pro last saw it. */
export interface BattleSide extends Ages {
  name: string;
  server: number | null;
  members: number;
  power: number;
  strongest: { name: string | null; power: number };
  /** Members whose build isn't known. They fight by their power alone. */
  unseen: number;
  /** Levels of Clan War Damage and Clan War Health. Null when the source doesn't say. */
  war: { damage: number; health: number } | null;
  techAsOf: string | null;
}
export interface BattleView {
  /** False when this site can't look clans up. */
  on: boolean;
  /** The clan faced in this war. */
  id: string | null;
  /** This clan isn't tied to its own record yet. */
  needsOurs: boolean;
  /** forgemaster.pro has nothing under one of the two. */
  missing: "ours" | "theirs" | null;
  updating: boolean;
  stuck: boolean;
  ours: BattleSide | null;
  theirs: BattleSide | null;
  odds: BrawlOdds | null;
}

/* Pictures of eggs and skills, by name. The site shows a plain shape for any it doesn't have. */
export const eggPicture = (rarity: Rarity) => `egg-${rarity}`;
export const skillPicture = (key: SkillKey) => `skill-${key}`;
export const PICTURES: string[] = [...RARITIES.map(eggPicture), ...SKILLS.map((s) => skillPicture(s.key))];

/** What one member is asked to do in a snipe. */
export interface CallUp {
  memberId: string;
  total: number;
  tasks: { task: string; points: number; group: ResourceGroup }[];
}
export interface Plan {
  day: ResourceDay;
  spendAt: string;
  cushionPercent: number;
  theirReserve: number;
  exclude: ResourceGroup[];
  note: string;
  callUps: CallUp[];
  updatedAt: string;
}

/* What the server accepts */

const name = (max: number) => z.string().trim().min(1, "Enter a name").max(max);
const level = z.number().int().min(0).max(200);
const score = z.number().int().min(0).max(1_000_000_000_000);

/** The game adds servers over time, so any number will do. */
export const MAX_SERVER = 9_999;
const server = z.number("Enter the server's number").int("Enter the server's number").min(1, "Servers start at 1").max(MAX_SERVER, "That server number is too high");
export const createClanSchema = z.object({
  name: name(40),
  tag: z.string().trim().max(8).default(""),
  server: server.nullable().default(null),
  playerName: name(30),
});
export const clanTechSchema = z.object({
  actions: z.partialRecord(z.enum(ACTION_KEYS as [ActionKey, ...ActionKey[]]), level).default({}),
  days: z.partialRecord(z.enum(WAR_DAYS.map(String) as [string, ...string[]]), level).default({}),
});
export const updateClanSchema = z.object({
  name: name(40).optional(),
  tag: z.string().trim().max(8).optional(),
  server: server.nullable().optional(),
  tech: clanTechSchema.optional(),
});
export const joinSchema = z.object({ playerName: name(30) });
export const addPlayersSchema = z.object({ names: z.array(name(30)).min(1, "Add at least one name").max(50) });
export const renameSchema = z.object({ playerName: name(30) });
export const roleSchema = z.object({ role: z.enum(["leader", "member"]) });
export const inviteSchema = z.object({ days: z.number().int().min(1).max(30).default(7) });
export const warSchema = z.object({
  opponent: z.string().trim().max(40).default(""),
  days: z
    .partialRecord(z.enum(WAR_DAYS.map(String) as [string, ...string[]]), z.object({ ours: score, theirs: score }))
    .default({}),
});
const gameKey = z.string().regex(/^[0-9a-f]{16}$/, "That isn't a clan's link from forgemaster.pro");
/** A clan's page on forgemaster.pro, or just the key at its end. */
export const gameClanSchema = z.object({ id: z.string().trim().max(300).transform((link) => /^(?:https?:\/\/\S*[#&?]k=)?([0-9a-f]{16})(?:&\S*)?$/i.exec(link)?.[1]?.toLowerCase() ?? link).pipe(gameKey).nullable() });
export const gamePlayerSchema = z.object({ id: gameKey.nullable() });
export const gameMatchSchema = z.object({
  match: z.array(z.object({ playerId: z.string(), memberId: z.string() })).max(50).default([]),
  add: z.array(z.string()).max(50).default([]),
});
export const planSchema = z.object({
  spendAt: z.iso.datetime(),
  cushionPercent: z.number().min(0).max(100).default(5),
  theirReserve: score.default(0),
  exclude: z.array(z.enum(RESOURCE_GROUP_KEYS as [ResourceGroup, ...ResourceGroup[]])).default([]),
  note: z.string().trim().max(500).default(""),
  memberIds: z.array(z.string()).min(1, "Pick at least one member").max(50),
});
export type PlanInput = z.input<typeof planSchema>;

/**
 * Resources a member is already asked to spend on another day this war.
 * Snipes that are over don't count, and keys come back every day.
 */
export function promisedTo(
  plans: { day: ResourceDay; spendAt: string | Date; callUps: CallUp[] }[],
  memberId: string,
  day: ResourceDay,
  now: Date,
): ResourceGroup[] {
  const groups = plans
    .filter((plan) => plan.day !== day && new Date(plan.spendAt) > now)
    .flatMap((plan) => plan.callUps.filter((call) => call.memberId === memberId).flatMap((call) => call.tasks.map((t) => t.group)))
    .filter((group) => group !== "keys");
  // Finishing tech on the spot takes gems too.
  if (groups.includes("tech")) groups.push("gems");
  return [...new Set(groups)];
}
