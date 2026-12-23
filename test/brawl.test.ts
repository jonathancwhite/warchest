import { describe, expect, it } from "vitest";
import { brawlOdds, type Fighter, type Lineup } from "../shared/war/brawl.js";

const fighter = (power: number, more: Partial<Fighter> = {}): Fighter => ({
  power, damage: power / 12, health: power / 4, ranged: false, attackSpeed: 1, critChance: 0.2, critDamage: 0.5, doubleChance: 0.3, blockChance: 0,
  lifesteal: 0.2, regen: 0, fifthAttack: 0, range: 3, moveSpeed: 1, ...more,
});
const clan = (count: number, power: number, war = 0, more?: Partial<Fighter>): Lineup => ({ fighters: Array.from({ length: count }, () => fighter(power, more)), others: [], war: { damage: war, health: war } });
const chance = async (a: Lineup, b: Lineup) => { const { win, lose } = await brawlOdds(a, b); return win + (1 - win - lose) / 2; };

describe("the brawl", () => {
  it("is even between equals, and mirrors", async () => {
    expect(await chance(clan(20, 1e9), clan(20, 1e9))).toBeGreaterThan(0.35);
    expect(await chance(clan(20, 1e9), clan(20, 1e9))).toBeLessThan(0.65);
    const [a, b] = [clan(20, 1.1e9), clan(20, 1e9)];
    expect(Math.abs((await chance(a, b)) + (await chance(b, a)) - 1)).toBeLessThan(0.12);
  });
  it("goes to the much stronger clan", async () => {
    expect(await chance(clan(20, 3e9), clan(20, 1e9))).toBeGreaterThan(0.95);
    expect(await chance(clan(10, 1e9), clan(40, 1e9))).toBeLessThan(0.05);
  });
  it("counts Clan War Damage and Health for both clans", async () => {
    expect(await chance(clan(20, 1e9, 60), clan(20, 1e9, 20))).toBeGreaterThan(0.95);
    expect(await chance(clan(20, 1e9, 20), clan(20, 1e9, 60))).toBeLessThan(0.05);
    // War tech can make up for power.
    expect(await chance(clan(20, 1e9, 60), clan(20, 1.5e9, 20))).toBeGreaterThan(0.95);
    // The same levels on both sides favor nobody.
    const even = await chance(clan(20, 1e9, 100), clan(20, 1e9, 100));
    expect(even).toBeGreaterThan(0.3);
    expect(even).toBeLessThan(0.7);
  });
  it("gives the same answer every time", async () => expect(await brawlOdds(clan(12, 1e9), clan(12, 1.05e9))).toEqual(await brawlOdds(clan(12, 1e9), clan(12, 1.05e9))));
  it("lets members nobody has seen fight by their power", async () => {
    const unseen: Lineup = { fighters: [], others: Array(20).fill(1e9), war: { damage: 0, health: 0 } };
    expect(await chance(unseen, clan(20, 4e8))).toBeGreaterThan(0.9);
    expect(await brawlOdds({ ...unseen, others: [] }, clan(3, 1))).toMatchObject({ win: 0, lose: 1 });
  });
});
