import { z } from "zod";
import {
  COSTS,
  DAILY_KEYS,
  MAX_FORGE_LEVEL,
  MAX_HATCH_SLOTS,
  MAX_SKILL_LEVEL,
  MIN_HATCH_SLOTS,
  PERSONAL_TECH,
  PERSONAL_TECH_KEYS,
  RARITIES,
  SKILL_COPIES,
  SKILL_RARITIES,
  SKILLS,
  type PersonalTechKey,
  type Rarity,
  type SkillKey,
  type SkillRarity,
} from "./data.js";

/** Blank is not zero: null means the member didn't say. The planner counts it as nothing. */
const count = z.number().int().min(0).max(1_000_000_000).nullable().default(null);
const smallCount = z.number().int().min(0).max(1_000_000).nullable().default(null);
const hours = z.number().min(0).max(2_000).default(0);

const byRarity = z.object(Object.fromEntries(RARITIES.map((r) => [r, smallCount])) as Record<Rarity, typeof smallCount>).prefault({});
const ownedSkill = z.object({
  level: z.number().int().min(1).max(MAX_SKILL_LEVEL).nullable().default(null),
  /** Spare copies: the number before the slash on the game's Skills tab. */
  copies: smallCount,
}).prefault({});
const ownedShape = Object.fromEntries(SKILLS.map((s) => [s.key, ownedSkill])) as Record<SkillKey, typeof ownedSkill>;
const skill = z.object({
  count: smallCount,
  /** Copies the next upgrade takes. The highest one when skills of a rarity differ. */
  copies: z.number().int().min(SKILL_COPIES[0]).max(SKILL_COPIES[SKILL_COPIES.length - 1]).nullable().default(null),
}).prefault({});
const skillsShape = Object.fromEntries(SKILL_RARITIES.map((r) => [r, skill])) as Record<SkillRarity, typeof skill>;
const techShape = Object.fromEntries(
  PERSONAL_TECH_KEYS.map((key) => [key, z.number().min(0).max(PERSONAL_TECH[key].max).default(0)]),
) as unknown as Record<PersonalTechKey, z.ZodDefault<z.ZodNumber>>;

/** What a member tells the clan they have. Numbers they can read off the game. */
export const resourcesSchema = z.object({
  hammers: count,
  keys: z.number().int().min(0).max(200).default(DAILY_KEYS),
  tickets: count,
  /** What the game asks now, after discounts. */
  ticketsPer5: z.number().min(1).max(COSTS.ticketsPer5Skills).nullable().default(null),
  ownedSkills: z.object(ownedShape).prefault({}),
  /** Totals by rarity, saved before skills were entered one by one. Each counts until a skill of its rarity is filled in. */
  skills: z.object(skillsShape).prefault({}),
  winders: count,
  windersPerMount: z.number().min(1).max(COSTS.windersPerMount).nullable().default(null),
  mounts: byRarity,
  coins: count,
  gems: count,
  vials: count,
  eggshells: count,
  /** Hatched pets. */
  pets: byRarity,
  /** Eggs in the bag, not in a slot. */
  eggs: byRarity,
  /** What sits in the hatching slots. Hours are as of the last update. */
  slots: z
    .array(z.object({ rarity: z.enum(RARITIES), hoursLeft: hours }))
    .max(MAX_HATCH_SLOTS)
    .default([]),
  slotCount: z.number().int().min(MIN_HATCH_SLOTS).max(MAX_HATCH_SLOTS).default(MIN_HATCH_SLOTS),
  forgeLevel: z.number().int().min(1).max(MAX_FORGE_LEVEL).default(1),
  /** Hours left on a running forge upgrade, 0 when none is running. */
  forgeHoursLeft: hours,
  /** Tier (1 to 6) the member is working through now. */
  techTier: z.number().int().min(1).max(6).default(1),
  /** The running research: its tier, or 0 when none is running. */
  researchTier: z.number().int().min(0).max(6).default(0),
  researchHoursLeft: hours,
  tech: z.object(techShape).prefault({}),
  /** For clan tech donations. They don't score. */
  greenVials: count,
  notes: z.string().trim().max(500).default(""),
});
export type Resources = z.infer<typeof resourcesSchema>;

/** The sum over rarities, or null when every one is blank. */
export function totalOf(counts: Record<string, number | null>): number | null {
  const known = Object.values(counts).filter((n) => n !== null);
  return known.length ? known.reduce((sum, n) => sum + n, 0) : null;
}
const filledIn = (r: Resources, rarity: Rarity) => SKILLS.some((s) => s.rarity === rarity && (r.ownedSkills[s.key].level !== null || r.ownedSkills[s.key].copies !== null));
/** Rarities where the old total still counts. */
export const oldSkillTotals = (r: Resources): SkillRarity[] => SKILL_RARITIES.filter((x) => r.skills[x].count !== null && !filledIn(r, x));
/** Spare copies of every skill. */
export const skillTotal = (r: Resources) =>
  totalOf({
    ...Object.fromEntries(SKILLS.map((s) => [s.key, r.ownedSkills[s.key].copies])),
    ...Object.fromEntries(oldSkillTotals(r).map((x) => [`old-${x}`, r.skills[x].count])),
  });

export const emptyResources = (): Resources => resourcesSchema.parse({});

/** The groups a leader can hold back in a plan. */
export const RESOURCE_GROUPS = {
  hammers: "Hammers",
  keys: "Dungeon keys",
  tickets: "Skill tickets",
  skillUpgrades: "Skill upgrades",
  winders: "Winders",
  mounts: "Mounts",
  coins: "Coins",
  gems: "Gems",
  tech: "Tech vials",
  hatch: "Hatching eggs",
  eggs: "Spare eggs",
  eggshells: "Eggshells",
  pets: "Pets",
} as const;
export type ResourceGroup = keyof typeof RESOURCE_GROUPS;
export const RESOURCE_GROUP_KEYS = Object.keys(RESOURCE_GROUPS) as ResourceGroup[];

/** Groups a member left blank, so a leader can ask instead of reading it as zero. */
export function leftBlank(r: Resources): ResourceGroup[] {
  const skillsKnown =
    SKILLS.some((s) => r.ownedSkills[s.key].level !== null && r.ownedSkills[s.key].copies !== null) ||
    oldSkillTotals(r).some((x) => r.skills[x].count === 0 || r.skills[x].copies !== null);
  const blank: Partial<Record<ResourceGroup, boolean>> = {
    hammers: r.hammers === null,
    tickets: r.tickets === null,
    skillUpgrades: !skillsKnown,
    winders: r.winders === null,
    mounts: totalOf(r.mounts) === null,
    coins: r.coins === null,
    gems: r.gems === null,
    tech: r.vials === null,
    eggs: totalOf(r.eggs) === null,
    eggshells: r.eggshells === null,
    pets: totalOf(r.pets) === null,
  };
  return RESOURCE_GROUP_KEYS.filter((group) => blank[group]);
}
