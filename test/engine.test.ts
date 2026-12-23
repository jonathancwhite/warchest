import { describe, expect, it } from "vitest";
import { clanBoost, forgePointsPerItem, levelUp, planSnipe, pointsNeeded, scoreMember, techUpgradeCost, type ClanTech } from "../shared/war/engine.js";
import { ACTION_KEYS, FORGE_POINT_SHARE, FORGE_UPGRADES, HATCH_HOURS, POINTS, RARITIES, RESOURCE_DAYS, skillCost, SKILLS, VICTORY_POINTS } from "../shared/war/data.js";
import { leftBlank, oldSkillTotals, resourcesSchema, skillTotal, totalOf } from "../shared/war/resources.js";

const have = (input: Record<string, unknown>) => resourcesSchema.parse({ keys: 0, ...input });
const points = (r: ReturnType<typeof have>, day: 1 | 2 | 3 | 4 | 5, action: string, extra = {}) =>
  scoreMember(r, { day, ...extra }).lines.filter((l) => l.action === action).reduce((s, l) => s + l.points, 0);

/**
 * Worked example: the War Resource Tracker sheet by blacky703, read Dec 23, 2026.
 * Three members, no clan tech.
 */
const sheet = [
  have({ keys: 8, hammers: 38_738, forgeLevel: 25, mounts: { common: 3_567 }, winders: 3_838, windersPerMount: 45, tickets: 29_488, ticketsPer5: 170, pets: { common: 483 }, tech: { extraMount: 0, freeForge: 10 } }),
  have({ keys: 8, hammers: 388, forgeLevel: 13, mounts: { common: 0 }, winders: 12_683, windersPerMount: 47.5, tickets: 288, ticketsPer5: 180, pets: { common: 27 }, tech: { extraMount: 10, freeForge: 0 } }),
  have({ keys: 8, hammers: 2_837, forgeLevel: 35, mounts: { common: 38 }, winders: 9_373, windersPerMount: 50, tickets: 49_438, ticketsPer5: 190, pets: { common: 1_873 }, tech: { extraMount: 15, freeForge: 10 } }),
];
const clan = (day: 1 | 2 | 3 | 4 | 5, action: string) => sheet.reduce((sum, r) => sum + points(r, day, action), 0);

describe("against the players' war sheet", () => {
  it("dungeon keys and pets match exactly", () => {
    expect(clan(1, "key")).toBe(72_000);
    expect(clan(3, "petMerge")).toBe(2_978_750);
  });
  it("skill summons match to within one skill a member (we don't count part of a summon)", () => {
    expect(clan(1, "skillSummon")).toBeGreaterThan(272_037 - 3 * 125);
    expect(clan(1, "skillSummon")).toBeLessThanOrEqual(272_037);
  });
  it("mount summons match to within one mount a member", () => {
    expect(clan(2, "mountSummon")).toBeGreaterThan(356_748 - 3 * 600 * 1.15);
    expect(clan(2, "mountSummon")).toBeLessThanOrEqual(356_748);
  });
  it("forging matches within 0.1%", () => {
    expect(Math.abs(clan(1, "forge") - 111_555) / 111_555).toBeLessThan(0.001);
  });
  it("mount merges count every mount summoned, where the sheet leaves out discounts and free mounts", () => {
    // The sheet uses winders / 50 for everyone: 2,473,728.
    expect(clan(2, "mountMerge")).toBeGreaterThan(2_473_728);
    expect(clan(2, "mountMerge")).toBeLessThan(2_473_728 * 1.02);
  });
});

describe("clan tech", () => {
  const full: ClanTech = { actions: { skillSummon: 10, mountSummon: 10, petMerge: 10 }, days: { 1: 10, 2: 10, 3: 10 } };
  it("adds the action and day bonuses: 125, 600 and 1,250 become 225, 1,080 and 2,250", () => {
    expect(POINTS.skillSummon * clanBoost(full, "skillSummon", 1)).toBeCloseTo(225);
    expect(POINTS.mountSummon * clanBoost(full, "mountSummon", 2)).toBeCloseTo(1_080);
    expect(POINTS.petMerge * clanBoost(full, "petMerge", 3)).toBeCloseTo(2_250);
  });
  it("gives 1,750 a pet with only the day node full", () => {
    expect(POINTS.petMerge * clanBoost({ actions: {}, days: { 3: 10 } }, "petMerge", 3)).toBeCloseTo(1_750);
  });
  it("counts levels past 10 at 1% each", () => {
    expect(clanBoost({ actions: { key: 15 }, days: {} }, "key", 1)).toBeCloseTo(1.45);
  });
});

describe("game data", () => {
  it("has 13 victory points in a week", () => {
    expect(Object.values(VICTORY_POINTS).reduce((a, b) => a + b)).toBe(13);
  });
  it("has 49 forge upgrades and 50 forge levels", () => {
    expect(FORGE_UPGRADES).toHaveLength(49);
    expect(FORGE_POINT_SHARE).toHaveLength(50);
    expect(FORGE_UPGRADES.slice(0, 34).reduce((s, [c]) => s + c, 0)).toBe(41_891_092);
    expect(FORGE_UPGRADES.slice(0, 34).reduce((s, [, , g]) => s + g, 0)).toBe(24_054);
    expect(FORGE_UPGRADES.slice(34).reduce((s, [c]) => s + c, 0)).toBe(345_000_000);
  });
  it("forged items are worth more as the forge levels up", () => {
    for (let level = 2; level <= 50; level++) expect(forgePointsPerItem(level)).toBeGreaterThanOrEqual(forgePointsPerItem(level - 1));
    expect(forgePointsPerItem(1)).toBe(1);
    expect(forgePointsPerItem(50)).toBe(3);
  });
  it("hatching pays about 800 points an hour at every rarity", () => {
    for (const r of RARITIES) expect(Math.abs(POINTS.hatch[r] / HATCH_HOURS[r] - 800)).toBeLessThan(20);
  });
});

describe("what scores when", () => {
  const everything = have({
    keys: 8, hammers: 100, tickets: 400, skills: { rare: { count: 9, copies: 4 } }, winders: 500, mounts: { common: 3 }, coins: 5_000_000, gems: 3_000, vials: 50_000,
    eggshells: 1_000, pets: { common: 4 }, eggs: { rare: 2 }, slots: [{ rarity: "mythic", hoursLeft: 0 }], forgeLevel: 20, techTier: 4,
  });
  it.each([
    [1, ["forge", "key", "skillSummon", "skillUpgrade"]],
    [2, ["forgeUpgrade", "mountMerge", "mountSummon", "tech"]],
    [3, ["forge", "hatch", "petMerge", "skillSummon", "skillUpgrade"]],
    [4, ["forgeUpgrade", "key", "mountMerge", "mountSummon"]],
    [5, ["forge", "hatch", "petMerge", "tech"]],
  ] as const)("day %i", (day, expected) => {
    const actions = [...new Set(scoreMember(everything, { day }).lines.map((l) => l.action))].sort();
    expect(actions).toEqual(expected);
  });
  it("adds up its own lines and never goes negative", () => {
    for (const day of RESOURCE_DAYS) {
      const s = scoreMember(everything, { day });
      expect(s.total).toBe(s.lines.reduce((a, l) => a + l.points, 0));
      for (const l of s.lines) expect(l.points).toBeGreaterThan(0);
    }
    expect(scoreMember(have({}), { day: 2 }).total).toBe(0);
  });
  it("leaves out held-back resources", () => {
    const all = scoreMember(everything, { day: 2 }).total;
    const held = scoreMember(everything, { day: 2, exclude: ["winders", "mounts"] });
    expect(held.total).toBeLessThan(all);
    expect(held.lines.some((l) => l.action.startsWith("mount"))).toBe(false);
  });
});

describe("winders and eggshells", () => {
  it("50 winders are worth 1,200: summon and merge", () => {
    expect(scoreMember(have({ winders: 50 }), { day: 2 }).total).toBe(1_200);
    expect(scoreMember(have({ winders: 49 }), { day: 2 }).total).toBe(0);
  });
  it("uses the price the member sees, and the full price when they left it blank", () => {
    expect(scoreMember(have({ winders: 35, windersPerMount: 35 }), { day: 4 }).total).toBe(1_200);
  });
  it("100 eggshells are worth 1,250", () => {
    expect(scoreMember(have({ eggshells: 1_099 }), { day: 3 }).total).toBe(12_500);
    expect(scoreMember(have({ eggshells: 1_000, tech: { extraEgg: 50 } }), { day: 3 }).total).toBe(18_750);
  });
});

describe("skills", () => {
  it("5 skills for the price of 5, at 125 points each", () => {
    expect(points(have({ tickets: 200 }), 1, "skillSummon")).toBe(625);
    expect(points(have({ tickets: 200, ticketsPer5: 160 }), 1, "skillSummon")).toBe(6 * 125);
  });
  it("has the game's 18 skills, three a rarity, and nine more after the third ascension", () => {
    expect(SKILLS).toHaveLength(27);
    expect(SKILLS.slice(0, 18).map((s) => s.rarity)).not.toContain("heroic");
    for (const rarity of RARITIES) expect(SKILLS.filter((s) => s.rarity === rarity)).toHaveLength(3);
    expect(new Set(SKILLS.map((s) => s.key)).size).toBe(27);
  });
  /** A player's Skills tab, Dec 23, 2026: level, copies held, and the price the game shows. */
  const tab = [
    ["meat", 29, 43, 7, 5], ["arrows", 31, 44, 8, 5], ["shout", 28, 33, 7, 4], ["shuriken", 11, 69, 4, 14], ["berserk", 11, 77, 4, 15],
    ["cannonBarrage", 12, 57, 4, 11], ["thorns", 1, 9, 2, 4], ["buff", 2, 4, 2, 2], ["arrowRain", 3, 8, 2, 3],
  ] as const;
  it.each(tab)("%s at level %i with %i copies costs %i and goes up %i levels", (_key, level, copies, cost, upgrades) => {
    expect(skillCost(level)).toBe(cost);
    expect(levelUp(level, copies).upgrades).toBe(upgrades);
  });
  it("adds that tab up to 63 upgrades and 7,875 points", () => {
    const r = have({ ownedSkills: Object.fromEntries(tab.map(([key, level, copies]) => [key, { level, copies }])) });
    expect(skillTotal(r)).toBe(344);
    expect(points(r, 1, "skillUpgrade")).toBe(7_875);
    expect(points(r, 5, "skillUpgrade")).toBe(0);
  });
  it("matches the published total of 688 copies from level 1 to 100, and stops there", () => {
    expect(levelUp(1, 687)).toMatchObject({ level: 99 });
    expect(levelUp(1, 688)).toEqual({ level: 100, upgrades: 99, left: 0 });
    expect(levelUp(100, 500)).toEqual({ level: 100, upgrades: 0, left: 500 });
  });
  it("counts an old total by rarity only until a skill of that rarity is filled in", () => {
    const skills = { common: { count: 80, copies: 8 }, rare: { count: 40, copies: 4 } };
    const r = have({ skills, ownedSkills: { meat: { level: 30, copies: 16 } } });
    expect(oldSkillTotals(r)).toEqual(["rare"]);
    expect(points(r, 1, "skillUpgrade")).toBe((2 + 10) * 125);
    expect(skillTotal(r)).toBe(56);
  });
  it("counts copies with no level as nothing", () => {
    const r = have({ ownedSkills: { meat: { copies: 500 } } });
    expect(points(r, 1, "skillUpgrade")).toBe(0);
    expect(leftBlank(r)).toContain("skillUpgrades");
  });
  it("counts the upgrades an old total can pay for", () => {
    const r = have({ skills: { common: { count: 48, copies: 8 }, epic: { count: 14, copies: 5 }, mythic: { count: 9 }, rare: { copies: 3 } } });
    // 6 common and 2 epic. Mythic has no upgrade cost, so it counts as none.
    expect(points(r, 1, "skillUpgrade")).toBe(8 * 125);
    expect(points(r, 3, "skillUpgrade")).toBe(8 * 125);
    expect(points(r, 2, "skillUpgrade")).toBe(0);
  });
});

describe("what a member leaves blank", () => {
  it("is not zero, and counts as nothing", () => {
    const r = have({ winders: 0, mounts: { epic: 2 } });
    expect(r.tickets).toBeNull();
    expect(r.winders).toBe(0);
    expect(leftBlank(r)).toContain("tickets");
    expect(leftBlank(r)).not.toContain("winders");
    expect(leftBlank(r)).not.toContain("mounts");
    for (const day of RESOURCE_DAYS) expect(scoreMember(have({}), { day }).total).toBe(0);
  });
  it("covers a skill count with no upgrade cost", () => {
    expect(leftBlank(have({ skills: { rare: { count: 4 } } }))).toContain("skillUpgrades");
    expect(leftBlank(have({ skills: { rare: { count: 4, copies: 2 } } }))).not.toContain("skillUpgrades");
  });
  it("adds up rarities, and stays blank when all of them are", () => {
    expect(totalOf(have({ pets: { common: 3, mythic: 1 } }).pets)).toBe(4);
    expect(totalOf(have({}).pets)).toBeNull();
  });
  it("green vials and notes never score", () => {
    for (const day of RESOURCE_DAYS) expect(scoreMember(have({ greenVials: 900, notes: "Away" }), { day }).total).toBe(0);
  });
});

describe("hatching", () => {
  it("counts an egg that is done, and the merge of its pet", () => {
    const r = have({ slots: [{ rarity: "mythic", hoursLeft: 0 }] });
    expect(scoreMember(r, { day: 3 }).total).toBe(25_600 + 1_250);
    expect(scoreMember(r, { day: 3, exclude: ["pets"] }).total).toBe(25_600);
  });
  it("only counts a slot that finishes in time", () => {
    const r = have({ slots: [{ rarity: "mythic", hoursLeft: 10 }] });
    expect(points(r, 3, "hatch")).toBe(0);
    expect(points(r, 3, "hatch", { hoursUntilSpend: 10 })).toBe(25_600);
    expect(points(r, 3, "hatch", { hoursUntilSpend: 4, hoursSinceUpdate: 6 })).toBe(25_600);
  });
  it("starts the best spare egg that can finish, one per empty slot, and merges the rest", () => {
    const r = have({ slotCount: 2, eggs: { mythic: 1, epic: 3 } });
    const s = scoreMember(r, { day: 3, hoursUntilSpend: 5 });
    // Two epics hatch and merge. The mythic takes 32 hours, so it can only be merged, with the last epic.
    expect(s.total).toBe(2 * 3_200 + 2 * 1_250 + 2 * 1_250);
    // With egg timers at +300%, a mythic takes 8 hours.
    const fast = have({ slotCount: 2, eggs: { mythic: 1 }, tech: { eggTimer: 300 } });
    expect(points(fast, 3, "hatch", { hoursUntilSpend: 8 })).toBe(25_600);
    expect(points(fast, 3, "hatch", { hoursUntilSpend: 7.9 })).toBe(0);
  });
});

describe("tech and forge", () => {
  it("prices a tier from its table and the member's own tech", () => {
    const none = have({}).tech;
    expect(techUpgradeCost(5, none)).toMatchObject({ vials: 5_266, gems: 677 });
    expect(techUpgradeCost(5, { ...none, techCost: 60, techTimer: 100 })).toMatchObject({ vials: 2_107, gems: 339 });
  });
  it("needs both vials and gems to finish an upgrade on the spot", () => {
    expect(points(have({ techTier: 5, vials: 5_266, gems: 677 }), 5, "tech")).toBe(90_700);
    expect(points(have({ techTier: 5, vials: 5_266, gems: 676 }), 5, "tech")).toBe(0);
    expect(points(have({ techTier: 5, vials: 5_265, gems: 677 }), 5, "tech")).toBe(0);
    expect(points(have({ techTier: 5, vials: 5_266 * 3, gems: 677 * 2 }), 5, "tech")).toBe(181_400);
  });
  it("needs no gems when the research has time to finish first", () => {
    expect(points(have({ techTier: 1, vials: 66 }), 5, "tech", { hoursUntilSpend: 2 })).toBe(920);
  });
  it("counts running research, and is blocked by it without gems", () => {
    const r = have({ researchTier: 4, researchHoursLeft: 10, techTier: 1, vials: 1_000, gems: 0 });
    expect(points(r, 2, "tech", { hoursUntilSpend: 10 })).toBe(47_800);
    expect(points(r, 2, "tech")).toBe(0);
    // 10 hours is 83 gems, then each tier I costs 5.
    expect(points({ ...r, gems: 93 }, 2, "tech")).toBe(47_800 + 2 * 920);
  });
  it("puts gems in tech before the forge, and only what the forge can take", () => {
    const r = have({ forgeLevel: 20, coins: 1_460_000, gems: 1_000, techTier: 3, vials: 1_194 });
    const s = scoreMember(r, { day: 2 });
    expect(s.lines.find((l) => l.action === "tech")?.points).toBe(26_000);
    // 261 gems on tech leaves 739, short of the 776 for the timer.
    expect(s.lines.find((l) => l.group === "gems")).toBeUndefined();
    expect(s.lines.find((l) => l.group === "coins")?.points).toBe(1_460 * 27);
    expect(scoreMember(r, { day: 4 }).lines.find((l) => l.group === "gems")?.points).toBe(776 * 50);
  });
  it("can't spend coins while a forge timer runs, unless gems skip it", () => {
    const r = have({ forgeLevel: 20, forgeHoursLeft: 10, coins: 1_570_000 });
    expect(scoreMember(r, { day: 2 }).total).toBe(0);
    expect(scoreMember(r, { day: 2, hoursUntilSpend: 10 }).total).toBe(1_570 * 27);
    expect(scoreMember({ ...r, gems: 83 }, { day: 2 }).total).toBe(83 * 50 + 1_570 * 27);
  });
  it("stops at forge level 35, where the forge has to ascend", () => {
    expect(scoreMember(have({ forgeLevel: 35, coins: 50_000_000 }), { day: 2 }).total).toBe(0);
  });
});

describe("snipe planning", () => {
  const m = (id: string, total: number, available = true) => ({ id, available, score: { total, lines: [] } });
  const input = { ours: 1_000_000, theirs: 1_500_000, cushionPercent: 0, theirReserve: 0 };
  it("needs one more than a tie, plus reserve and cushion", () => {
    expect(pointsNeeded(input)).toBe(500_001);
    expect(pointsNeeded({ ...input, cushionPercent: 10, theirReserve: 500_000 })).toBe(1_200_001);
    expect(pointsNeeded({ ...input, ours: 2_000_000 })).toBe(0);
  });
  it("picks the fewest members, then the smallest last pick that still covers", () => {
    const r = planSnipe(input, [m("a", 300_000), m("b", 400_000), m("c", 150_000), m("d", 90_000)]);
    expect(r.selected).toEqual(["b", "c"]);
    expect(r).toMatchObject({ needed: 500_001, selectedTotal: 550_000, margin: 49_999, verdict: "covered", potential: 940_000 });
  });
  it("says short when everyone together can't do it", () => {
    const r = planSnipe(input, [m("a", 300_000), m("b", 200_000)]);
    expect(r).toMatchObject({ verdict: "short", margin: -1, selected: ["a", "b"] });
  });
  it("leaves out members who can't be there", () => {
    expect(planSnipe(input, [m("a", 900_000, false), m("b", 200_000)]).verdict).toBe("short");
  });
  it("respects a hand-picked list", () => {
    const r = planSnipe(input, [m("a", 600_000), m("b", 200_000)], ["b"]);
    expect(r).toMatchObject({ selected: ["b"], selectedTotal: 200_000, verdict: "short" });
  });
  it("asks nobody when already ahead", () => {
    expect(planSnipe({ ...input, ours: 9_000_000 }, [m("a", 1)])).toMatchObject({ verdict: "ahead", selected: [] });
  });
});

it("every action key has a day", () => expect(ACTION_KEYS).toHaveLength(10));
