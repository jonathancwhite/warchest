import {
  ACTIONS,
  CLAN_TECH,
  COSTS,
  FORGE_ASCENSION_GATE,
  FORGE_POINT_SHARE,
  FORGE_UPGRADES,
  GEMS_PER_HOUR,
  HATCH_HOURS,
  LEVELS_PER_NODE,
  MAX_SKILL_LEVEL,
  POINTS,
  RARITIES,
  RESOURCE_DAYS,
  SKILLS,
  TECH_TIERS,
  skillCost,
  type ActionKey,
  type Rarity,
  type ResourceDay,
  type WarDay,
} from "./data.js";
import { oldSkillTotals, totalOf, type ResourceGroup, type Resources } from "./resources.js";

/** Levels of the clan's "war points from ..." and "Clan War Day N" nodes. */
export interface ClanTech {
  actions: Partial<Record<ActionKey, number>>;
  days: Partial<Record<WarDay, number>>;
}

export interface ScoreLine {
  action: ActionKey;
  group: ResourceGroup;
  /** Plain words for the member: what to do. */
  task: string;
  /** How many scoring actions. Can be a fraction where luck is involved. */
  count: number;
  /** Base points for one, before clan tech. */
  each: number;
  points: number;
}

export interface MemberScore {
  total: number;
  lines: ScoreLine[];
}

export interface ScoreOptions {
  day: ResourceDay;
  clanTech?: ClanTech;
  /** Hours from now until the clan spends. */
  hoursUntilSpend?: number;
  /** Hours since the member last updated their numbers. */
  hoursSinceUpdate?: number;
  /** Resources to leave alone: held back, or already promised to another day. */
  exclude?: Iterable<ResourceGroup>;
}

const pct = (value: number) => value / 100;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${Math.round(n) === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function nodePercent(level = 0): number {
  const base = Math.min(level, CLAN_TECH.maxLevel) * CLAN_TECH.percentPerLevel;
  const extra = Math.max(0, level - CLAN_TECH.maxLevel) * CLAN_TECH.percentPerExtraLevel;
  return base + extra;
}

/** Clan tech multiplier for one action on one day. The two nodes add up. */
export function clanBoost(clanTech: ClanTech | undefined, action: ActionKey, day: WarDay): number {
  return 1 + pct(nodePercent(clanTech?.actions[action]) + nodePercent(clanTech?.days[day]));
}

/** Average base points for one forged item at a forge level. */
export function forgePointsPerItem(level: number): number {
  const [one, two] = FORGE_POINT_SHARE[Math.min(Math.max(level, 1), FORGE_POINT_SHARE.length) - 1];
  return (one + two * 2 + (100 - one - two) * 3) / 100;
}

/** Spends a skill's copies level by level. The price goes up on the way. */
export function levelUp(level: number, copies: number): { upgrades: number; level: number; left: number } {
  let to = level;
  let left = copies;
  while (to < MAX_SKILL_LEVEL && left >= skillCost(to)) {
    left -= skillCost(to);
    to += 1;
  }
  return { upgrades: to - level, level: to, left };
}

/** Skill upgrades the copies on hand can pay for. A skill with no level given counts as none. */
export function skillUpgrades(r: Resources): number {
  const owned = SKILLS.reduce((sum, { key }) => {
    const { level, copies } = r.ownedSkills[key];
    return sum + (level && copies ? levelUp(level, copies).upgrades : 0);
  }, 0);
  return oldSkillTotals(r).reduce((sum, rarity) => {
    const { count, copies } = r.skills[rarity];
    return sum + (count && copies ? Math.floor(count / copies) : 0);
  }, owned);
}

/** Vials, hours and gems for an average level in a tier, after the member's own tech. */
export function techUpgradeCost(tier: number, tech: Resources["tech"]) {
  const row = TECH_TIERS[tier - 1];
  const speed = 1 + pct(tech.techTimer);
  return {
    vials: Math.ceil((row.vials / LEVELS_PER_NODE) * (1 - pct(tech.techCost))),
    hours: row.hours / LEVELS_PER_NODE / speed,
    gems: Math.max(1, Math.ceil(row.gems / LEVELS_PER_NODE / speed)),
  };
}

const skipGems = (hours: number) => (hours <= 0 ? 0 : Math.max(1, Math.ceil(hours * GEMS_PER_HOUR)));

/** Tech upgrades that can be finished by the time the clan spends. */
function runTech(r: Resources, gems: number, vials: number, prep: number, since: number) {
  const done: number[] = [];
  let gemsUsed = 0;
  let vialsUsed = 0;
  let freeHours = prep;
  if (r.researchTier > 0) {
    const left = r.researchHoursLeft - since - prep;
    const need = skipGems(left);
    // The bench is busy: without the gems to finish this one, nothing else can start.
    if (need > gems) return { done, gemsUsed, vialsUsed };
    gemsUsed += need;
    done.push(r.researchTier);
    freeHours = 0;
  }
  const cost = techUpgradeCost(r.techTier, r.tech);
  for (;;) {
    const need = freeHours > 0 ? Math.min(cost.gems, skipGems(cost.hours - freeHours)) : cost.gems;
    if (vials - vialsUsed < cost.vials || gems - gemsUsed < need) break;
    vialsUsed += cost.vials;
    gemsUsed += need;
    done.push(r.techTier);
    freeHours = 0;
  }
  return { done, gemsUsed, vialsUsed };
}

/** Coins and gems the forge can take: pay a level, skip its timer, pay the next. */
function runForge(r: Resources, coins: number, gems: number, hoursPassed: number) {
  let level = r.forgeLevel;
  let coinsUsed = 0;
  let gemsUsed = 0;
  const pay = (need: number) => {
    const spend = Math.min(need, gems - gemsUsed);
    gemsUsed += spend;
    return spend >= need;
  };
  const running = r.forgeHoursLeft - hoursPassed;
  if (running > 0) {
    if (!pay(skipGems(running))) return { coinsUsed, gemsUsed: 0 };
    level += 1;
  } else if (r.forgeHoursLeft > 0) {
    level += 1;
  }
  while (level !== FORGE_ASCENSION_GATE && level <= FORGE_UPGRADES.length) {
    const [fullCost, steps, fullGems] = FORGE_UPGRADES[level - 1];
    const step = Math.floor((fullCost / steps) * (1 - pct(r.tech.forgeCost)));
    const canPay = Math.min(steps, Math.floor((coins - coinsUsed) / step));
    coinsUsed += canPay * step;
    if (canPay < steps) break;
    const skip = Math.max(1, Math.ceil(fullGems / (1 + pct(r.tech.forgeTimer))));
    if (gems - gemsUsed < skip) break;
    gemsUsed += skip;
    level += 1;
  }
  return { coinsUsed, gemsUsed };
}

/** One finished egg per slot: what is in there now, plus the best spare egg for each empty slot. */
function fillSlots(r: Resources, prep: number, since: number, useSpare: boolean) {
  const speed = 1 + pct(r.tech.eggTimer);
  const ready: Rarity[] = [];
  const toStart: Rarity[] = [];
  const spare = Object.fromEntries(RARITIES.map((rarity) => [rarity, r.eggs[rarity] ?? 0])) as Record<Rarity, number>;
  for (const slot of r.slots) if (slot.hoursLeft - since <= prep) ready.push(slot.rarity);
  if (useSpare) {
    const byValue = [...RARITIES].reverse();
    for (let free = r.slotCount - r.slots.length; free > 0; free--) {
      const pick = byValue.find((rarity) => spare[rarity] > 0 && HATCH_HOURS[rarity] / speed <= prep);
      if (!pick) break;
      spare[pick] -= 1;
      toStart.push(pick);
    }
  }
  return { ready, toStart, spare };
}

const tally = <T extends string | number>(items: T[]) =>
  [...items.reduce((map, item) => map.set(item, (map.get(item) ?? 0) + 1), new Map<T, number>())];

/** What one member can score on one day by spending what they have. */
export function scoreMember(r: Resources, options: ScoreOptions): MemberScore {
  const { day, clanTech } = options;
  const prep = Math.max(0, options.hoursUntilSpend ?? 0);
  const since = Math.max(0, options.hoursSinceUpdate ?? 0);
  const excluded = new Set(options.exclude ?? []);
  const use = (group: ResourceGroup) => !excluded.has(group);
  const lines: ScoreLine[] = [];
  const add = (action: ActionKey, group: ResourceGroup, count: number, each: number, task: string) => {
    if (count <= 0 || !(ACTIONS[action].days as readonly number[]).includes(day)) return;
    // The nudge keeps 0.1 + 0.2 style noise from dropping a whole point.
    const points = Math.floor(count * each * clanBoost(clanTech, action, day) + 1e-6);
    lines.push({ action, group, task, count, each, points });
  };

  if (use("hammers") && r.hammers) {
    const items = r.hammers / (1 - pct(r.tech.freeForge));
    add("forge", "hammers", items, forgePointsPerItem(r.forgeLevel), `Forge with ${plural(r.hammers, "hammer")}`);
  }
  if (use("keys")) add("key", "keys", r.keys, POINTS.key, `Use ${plural(r.keys, "dungeon key")}`);
  if (use("tickets")) {
    const skills = Math.floor((r.tickets ?? 0) / ((r.ticketsPer5 ?? COSTS.ticketsPer5Skills) / 5) + 1e-9);
    add("skillSummon", "tickets", skills, POINTS.skillSummon, `Summon ${plural(skills, "skill")}`);
  }
  if (use("skillUpgrades")) {
    const upgrades = skillUpgrades(r);
    add("skillUpgrade", "skillUpgrades", upgrades, POINTS.skillUpgrade, `Upgrade skills ${plural(upgrades, "time")}`);
  }

  if (day === 2 || day === 4) {
    if (use("winders")) {
      const summons = Math.floor((r.winders ?? 0) / (r.windersPerMount ?? COSTS.windersPerMount) + 1e-9);
      const gained = summons * (1 + pct(r.tech.extraMount));
      add("mountSummon", "winders", gained, POINTS.mountSummon, `Summon ${plural(summons, "mount")}`);
      add("mountMerge", "winders", gained, POINTS.mountMerge, `Merge the ${fmt(gained)} you summon`);
    }
    const mounts = totalOf(r.mounts) ?? 0;
    if (use("mounts")) add("mountMerge", "mounts", mounts, POINTS.mountMerge, `Merge ${plural(mounts, "spare mount")}`);
  }

  if (day === 2 || day === 4 || day === 5) {
    const gems = use("gems") ? (r.gems ?? 0) : 0;
    const coins = use("coins") ? (r.coins ?? 0) : 0;
    const vials = use("tech") ? (r.vials ?? 0) : 0;
    // Gems on tech beat gems on the forge at every tier, so tech goes first.
    const tech =
      day !== 4 && use("tech") ? runTech(r, gems, vials, prep, since) : { done: [], gemsUsed: 0, vialsUsed: 0 };
    for (const [tier, n] of tally(tech.done))
      add("tech", "tech", n, POINTS.tech[tier - 1], `Finish ${plural(n, `tier ${TECH_TIERS[tier - 1].name} upgrade`)}`);
    if (day !== 5) {
      const forge = runForge(r, coins, gems - tech.gemsUsed, since + prep);
      add("forgeUpgrade", "coins", Math.floor(forge.coinsUsed / 1000), POINTS.per1000Coins, `Put ${fmt(forge.coinsUsed)} coins in the forge`);
      add("forgeUpgrade", "gems", forge.gemsUsed, POINTS.perGemOnForge, `Skip forge timers with ${plural(forge.gemsUsed, "gem")}`);
    }
  }

  if (day === 3 || day === 5) {
    const slots = fillSlots(r, prep, since, use("hatch"));
    if (use("hatch")) {
      for (const [rarity, n] of tally(slots.ready))
        add("hatch", "hatch", n, POINTS.hatch[rarity], `Hatch ${plural(n, `${cap(rarity)} egg`)} from your slots`);
      for (const [rarity, n] of tally(slots.toStart))
        add("hatch", "hatch", n, POINTS.hatch[rarity], `Start ${plural(n, `${cap(rarity)} egg`)} now, hatch on the day`);
      const hatched = slots.ready.length + slots.toStart.length;
      if (use("pets")) add("petMerge", "hatch", hatched, POINTS.petMerge, `Merge the ${plural(hatched, "pet")} you hatch`);
    }
    if (use("eggs")) {
      const spare = RARITIES.reduce((sum, rarity) => sum + slots.spare[rarity], 0);
      add("petMerge", "eggs", spare, POINTS.petMerge, `Merge ${plural(spare, "spare egg")}`);
    }
    if (use("eggshells")) {
      const bought = Math.floor((r.eggshells ?? 0) / COSTS.shellsPerEgg);
      const eggs = bought * (1 + pct(r.tech.extraEgg));
      add("petMerge", "eggshells", eggs, POINTS.petMerge, `Summon ${plural(bought, "egg")} and merge them`);
    }
    const pets = totalOf(r.pets) ?? 0;
    if (use("pets")) add("petMerge", "pets", pets, POINTS.petMerge, `Merge ${plural(pets, "spare pet")}`);
  }

  lines.sort((a, b) => b.points - a.points);
  return { total: lines.reduce((sum, line) => sum + line.points, 0), lines };
}

export interface SnipeInput {
  ours: number;
  theirs: number;
  /** Extra margin over the rival, in percent of their score. */
  cushionPercent: number;
  /** Points the rival might still add before the day ends. */
  theirReserve: number;
}

export interface SnipeMember {
  id: string;
  score: MemberScore;
  /** Members who can't be online then are left out of the count. */
  available: boolean;
}

export interface SnipeResult {
  /** Points the clan has to add to win the day. 0 when already ahead. */
  needed: number;
  /** Everyone who is available, spending everything. */
  potential: number;
  selected: string[];
  selectedTotal: number;
  /** selectedTotal minus needed. Negative means short. */
  margin: number;
  verdict: "ahead" | "covered" | "short";
}

/** Points needed to finish the day in front. A tie doesn't win, so it's one more. */
export function pointsNeeded({ ours, theirs, cushionPercent, theirReserve }: SnipeInput): number {
  const target = Math.ceil((theirs + theirReserve) * (1 + pct(cushionPercent))) + 1;
  return Math.max(0, target - ours);
}

/**
 * Can the clan take the day? Without a chosen list, picks the fewest members
 * who cover the gap, biggest stockpile first.
 */
export function planSnipe(input: SnipeInput, members: SnipeMember[], chosen?: string[]): SnipeResult {
  const needed = pointsNeeded(input);
  const ready = members
    .filter((m) => m.available && m.score.total > 0)
    .sort((a, b) => b.score.total - a.score.total || a.id.localeCompare(b.id));
  const potential = ready.reduce((sum, m) => sum + m.score.total, 0);

  let selected: string[];
  if (chosen) {
    const wanted = new Set(chosen);
    selected = ready.filter((m) => wanted.has(m.id)).map((m) => m.id);
  } else {
    selected = [];
    let running = 0;
    for (const m of ready) {
      if (running >= needed) break;
      selected.push(m.id);
      running += m.score.total;
    }
    // Swap the last pick for the smallest stockpile that still covers, so nobody overspends.
    if (running >= needed && selected.length > 0) {
      const last = ready[selected.length - 1];
      const before = running - last.score.total;
      const cheaper = [...ready.slice(selected.length - 1)].reverse().find((m) => before + m.score.total >= needed);
      if (cheaper) selected[selected.length - 1] = cheaper.id;
    }
  }
  const byId = new Map(ready.map((m) => [m.id, m]));
  const selectedTotal = selected.reduce((sum, id) => sum + (byId.get(id)?.score.total ?? 0), 0);
  const margin = selectedTotal - needed;
  return {
    needed,
    potential,
    selected,
    selectedTotal,
    margin,
    verdict: needed === 0 ? "ahead" : margin >= 0 ? "covered" : "short",
  };
}

export { RESOURCE_DAYS };
