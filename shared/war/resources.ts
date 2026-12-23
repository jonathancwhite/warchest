import { z } from "zod";
import {
  DAILY_KEYS,
  MAX_FORGE_LEVEL,
  MAX_HATCH_SLOTS,
  MIN_HATCH_SLOTS,
  PERSONAL_TECH,
  PERSONAL_TECH_KEYS,
  RARITIES,
  type PersonalTechKey,
  type Rarity,
} from "./data.js";

const count = z.number().int().min(0).max(1_000_000_000).default(0);
const smallCount = z.number().int().min(0).max(1_000_000).default(0);
const hours = z.number().min(0).max(2_000).default(0);

const eggsShape = Object.fromEntries(RARITIES.map((r) => [r, smallCount])) as Record<Rarity, typeof smallCount>;
const techShape = Object.fromEntries(
  PERSONAL_TECH_KEYS.map((key) => [key, z.number().min(0).max(PERSONAL_TECH[key].max).default(0)]),
) as unknown as Record<PersonalTechKey, z.ZodDefault<z.ZodNumber>>;

/** What a member tells the clan they have. Numbers they can read off the game. */
export const resourcesSchema = z.object({
  hammers: count,
  keys: z.number().int().min(0).max(200).default(DAILY_KEYS),
  tickets: count,
  skillUpgrades: smallCount,
  winders: count,
  mounts: smallCount,
  coins: count,
  gems: count,
  vials: count,
  eggshells: count,
  pets: smallCount,
  eggs: z.object(eggsShape).prefault({}),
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
});
export type Resources = z.infer<typeof resourcesSchema>;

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
