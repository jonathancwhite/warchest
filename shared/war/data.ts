/**
 * Every game value the site uses, in one place.
 *
 * Checked Dec 23, 2026 against game version 2.13.0. Sources and the values that
 * sources disagree on are in docs/research.md. To correct a number after a game
 * update, change it here and nowhere else.
 */

export const GAME_VERSION = "2.13.0";
export const VALUES_CHECKED = "2026-12-23";

export const RARITIES = [
  "common",
  "rare",
  "epic",
  "legendary",
  "ultimate",
  "mythic",
  "heroic",
  "infinite",
  "eternal",
] as const;
export type Rarity = (typeof RARITIES)[number];

export const WAR_DAYS = [1, 2, 3, 4, 5, 6] as const;
export type WarDay = (typeof WAR_DAYS)[number];
/** Days that are won by spending resources. Day 6 is fighting. */
export const RESOURCE_DAYS = [1, 2, 3, 4, 5] as const;
export type ResourceDay = (typeof RESOURCE_DAYS)[number];

export const VICTORY_POINTS: Record<WarDay, number> = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 2, 6: 4 };
export const VICTORY_POINTS_TO_WIN = 7;
export const MAX_CLAN_MEMBERS = 50;

/** Everything that scores, with the days it scores on. */
export const ACTIONS = {
  forge: { label: "Forge items", days: [1, 3, 5] },
  key: { label: "Use dungeon keys", days: [1, 4] },
  skillSummon: { label: "Summon skills", days: [1, 3] },
  skillUpgrade: { label: "Upgrade skills", days: [1, 3] },
  forgeUpgrade: { label: "Spend on forge upgrades", days: [2, 4] },
  tech: { label: "Finish tech upgrades", days: [2, 5] },
  mountSummon: { label: "Summon mounts", days: [2, 4] },
  mountMerge: { label: "Merge mounts", days: [2, 4] },
  hatch: { label: "Hatch eggs", days: [3, 5] },
  petMerge: { label: "Merge pets and eggs", days: [3, 5] },
} as const satisfies Record<string, { label: string; days: readonly ResourceDay[] }>;
export type ActionKey = keyof typeof ACTIONS;
export const ACTION_KEYS = Object.keys(ACTIONS) as ActionKey[];

/** Base war points, before clan tech. */
export const POINTS = {
  key: 3000,
  skillSummon: 125,
  skillUpgrade: 125,
  per1000Coins: 27,
  perGemOnForge: 50,
  mountSummon: 600,
  mountMerge: 600,
  petMerge: 1250,
  /** By tier, I to VI. */
  tech: [920, 9_000, 26_000, 47_800, 90_700, 181_000],
  hatch: {
    common: 400,
    rare: 1_600,
    epic: 3_200,
    legendary: 6_400,
    ultimate: 12_800,
    mythic: 25_600,
    heroic: 33_000,
    infinite: 45_000,
    eternal: 65_000,
  } satisfies Record<Rarity, number>,
} as const;

/** Before a member's own discounts. */
export const COSTS = {
  windersPerMount: 50,
  /** Skills are summoned five at a time. */
  ticketsPer5Skills: 200,
  shellsPerEgg: 100,
} as const;

/** Every skill, in the order the game's Skills tab shows them. Three a rarity. */
export const SKILLS = [
  { key: "meat", name: "Meat", rarity: "common" },
  { key: "arrows", name: "Arrows", rarity: "common" },
  { key: "shout", name: "Shout", rarity: "common" },
  { key: "shuriken", name: "Shuriken", rarity: "rare" },
  { key: "berserk", name: "Berserk", rarity: "rare" },
  { key: "cannonBarrage", name: "Cannon Barrage", rarity: "rare" },
  { key: "thorns", name: "Thorns", rarity: "epic" },
  { key: "buff", name: "Buff", rarity: "epic" },
  { key: "arrowRain", name: "Arrow Rain", rarity: "epic" },
  { key: "morale", name: "Morale", rarity: "legendary" },
  { key: "meteorite", name: "Meteorite", rarity: "legendary" },
  { key: "bomb", name: "Bomb", rarity: "legendary" },
  { key: "stampede", name: "Stampede", rarity: "ultimate" },
  { key: "worm", name: "Worm", rarity: "ultimate" },
  { key: "lightning", name: "Lightning", rarity: "ultimate" },
  { key: "higherMorale", name: "Higher Morale", rarity: "mythic" },
  { key: "strafeRun", name: "Strafe Run", rarity: "mythic" },
  { key: "drone", name: "Drone", rarity: "mythic" },
  // These nine only drop after the third skill ascension. Until then the game counts 18.
  { key: "fallingBlades", name: "Falling Blades", rarity: "heroic" },
  { key: "barrelRoll", name: "Barrel Roll", rarity: "heroic" },
  { key: "ghostRush", name: "Ghost Rush", rarity: "heroic" },
  { key: "stomp", name: "Stomp", rarity: "infinite" },
  { key: "firingSquad", name: "Firing Squad", rarity: "infinite" },
  { key: "infiniteRenewal", name: "Infinite Renewal", rarity: "infinite" },
  { key: "deathLaser", name: "Death Laser", rarity: "eternal" },
  { key: "giantForge", name: "Giant Forge", rarity: "eternal" },
  { key: "eternalLeaves", name: "Eternal Leaves", rarity: "eternal" },
] as const satisfies readonly { key: string; name: string; rarity: Rarity }[];
export type SkillKey = (typeof SKILLS)[number]["key"];

export const MAX_SKILL_LEVEL = 100;
/** Copies for the next level, from this level on. The same for every rarity. */
const SKILL_COST_FROM = [[30, 8], [26, 7], [22, 6], [15, 5], [11, 4], [6, 3], [1, 2]] as const;
export const skillCost = (level: number): number => SKILL_COST_FROM.find(([from]) => level >= from)?.[1] ?? 2;

/** For totals by rarity, which is how skills were entered at first. */
export const SKILL_RARITIES = ["common", "rare", "epic", "legendary", "ultimate", "mythic"] as const;
export type SkillRarity = (typeof SKILL_RARITIES)[number];
export const SKILL_COPIES = [2, 3, 4, 5, 6, 7, 8] as const;

/** Free keys a day: 2 in each of 4 dungeons. */
export const DAILY_KEYS = 8;

/** Base hours in a hatching slot. */
export const HATCH_HOURS: Record<Rarity, number> = {
  common: 0.5,
  rare: 2,
  epic: 4,
  legendary: 8,
  ultimate: 16,
  mythic: 32,
  heroic: 41,
  infinite: 55,
  eternal: 83,
};
export const MIN_HATCH_SLOTS = 2;
export const MAX_HATCH_SLOTS = 4;

/**
 * Gems to skip one hour of a forge or tech timer. Matches the gem tables for
 * both. No source gives a rate for hatching, so hatching is never skipped.
 */
export const GEMS_PER_HOUR = 8.28;

/** One tech node in a tier: five levels. Vials, hours and gems for all five. */
export const TECH_TIERS = [
  { name: "I", vials: 328, hours: 2 + 35 / 60, gems: 22 },
  { name: "II", vials: 1_766, hours: 63.47, gems: 525 },
  { name: "III", vials: 5_968, hours: 157.6, gems: 1_305 },
  { name: "IV", vials: 12_534, hours: 253.8, gems: 2_102 },
  { name: "V", vials: 26_326, hours: 408.75, gems: 3_385 },
  { name: "VI", vials: 107_000, hours: 658.2, gems: 5_450 },
] as const;
export const LEVELS_PER_NODE = 5;

/** Coins, payment steps and timer gems to go from level (index + 1) to the next. */
export const FORGE_UPGRADES: readonly (readonly [coins: number, steps: number, gems: number])[] = [
  [400, 1, 1], [700, 1, 2], [1_500, 1, 4], [3_500, 1, 8], [10_000, 1, 17],
  [25_000, 1, 63], [50_000, 1, 109], [99_999, 3, 155], [150_000, 3, 201], [249_999, 3, 247],
  [349_998, 3, 293], [450_000, 4, 339], [600_000, 4, 385], [800_000, 5, 431], [910_000, 5, 477],
  [1_020_000, 6, 523], [1_129_996, 7, 569], [1_240_000, 8, 638], [1_350_000, 9, 707], [1_460_000, 10, 776],
  [1_570_000, 10, 845], [1_680_000, 10, 914], [1_790_000, 10, 983], [1_900_000, 10, 1_052], [2_010_000, 10, 1_121],
  [2_120_000, 10, 1_190], [2_230_000, 10, 1_259], [2_340_000, 10, 1_328], [2_450_000, 10, 1_397], [2_560_000, 10, 1_466],
  [2_670_000, 10, 1_535], [2_780_000, 10, 1_604], [2_890_000, 10, 1_673], [3_000_000, 10, 1_742],
  // Past 35 only after Forge Ascension 3.
  [5_500_000, 10, 4_042], [8_000_000, 10, 4_180], [10_500_000, 10, 4_318], [13_000_000, 10, 4_456], [15_500_000, 10, 4_594],
  [18_000_000, 10, 4_732], [20_500_000, 10, 4_870], [23_000_000, 10, 5_008], [25_500_000, 10, 5_146], [28_000_000, 10, 5_284],
  [30_500_000, 10, 5_422], [33_000_000, 10, 5_560], [35_500_000, 10, 5_698], [38_000_000, 10, 5_836], [40_500_000, 10, 5_974],
];
export const MAX_FORGE_LEVEL = 50;
/** Forge upgrades stop here until the forge has ascended three times. */
export const FORGE_ASCENSION_GATE = 35;

/**
 * Share of forged items worth 1 and 2 points at each forge level, in percent.
 * The rest are worth 3. Primitive to Early-Modern give 1, Modern to
 * Interstellar give 2, Multiverse and up give 3.
 */
export const FORGE_POINT_SHARE: readonly (readonly [one: number, two: number])[] = [
  [100, 0], [100, 0], [100, 0], [100, 0], [100, 0], [100, 0], [100, 0], [99.8, 0.2], [99, 1], [98, 2],
  [95.9, 4.1], [91.5, 8.5], [83, 17], [65.95, 34.05], [31.75, 68.25], [21.5, 78.5], [0, 99.95], [0, 99.75], [0, 99.5], [0, 98.95],
  [0, 97.75], [0, 95.5], [0, 91], [0, 81.98], [0, 63.95], [0, 43.75], [0, 31.5], [0, 21], [0, 6.98], [0, 0],
  ...Array.from({ length: 20 }, () => [0, 0] as const),
];

/** Clan tech: one node per action and one per war day. */
export const CLAN_TECH = {
  percentPerLevel: 4,
  maxLevel: 10,
  /** Unconfirmed: levels past the max, likely only once the whole tree is full. */
  percentPerExtraLevel: 1,
} as const;

/** The most a member's own tech tree can give, in percent. Summon discounts are entered as the price itself. */
export const PERSONAL_TECH = {
  extraMount: { label: "Extra mount chance", max: 50, sign: "+" },
  extraEgg: { label: "Extra egg chance", max: 50, sign: "+" },
  freeForge: { label: "Free forge chance", max: 25, sign: "+" },
  forgeCost: { label: "Forge upgrade cost", max: 30, sign: "-" },
  forgeTimer: { label: "Forge timer speed", max: 60, sign: "+" },
  techCost: { label: "Tech upgrade cost", max: 60, sign: "-" },
  techTimer: { label: "Tech research speed", max: 100, sign: "+" },
  eggTimer: { label: "Egg timer speed", max: 600, sign: "+" },
} as const;
export type PersonalTechKey = keyof typeof PERSONAL_TECH;
export const PERSONAL_TECH_KEYS = Object.keys(PERSONAL_TECH) as PersonalTechKey[];

/** Values no source settles. Shown in the app wherever they change a number. */
export const UNCONFIRMED = {
  extraMountsScore: "Free mounts from Extra Mount Chance are counted as summons. A player's war sheet does the same.",
  hatchThenMerge: "A pet hatched that day is counted again if it is merged that day.",
  clanTechPastMax: "Clan tech past level 10 is counted at +1% a level.",
} as const;
