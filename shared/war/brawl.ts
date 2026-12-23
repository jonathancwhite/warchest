/**
 * The all-out brawl on Day 6: every member of both clans in one fight, two minutes at most.
 * This plays it out many times from both clans' builds. What is known and what is guessed is in docs/clan-battle.md.
 */
export interface Fighter {
  power: number;
  /** As the game shows them, with gear, pets and passive clan tech in. Clan War Damage and Health come on top. */
  damage: number;
  health: number;
  ranged: boolean;
  /** Bonuses as fractions: 0.5 is +50%. */
  attackSpeed: number;
  critChance: number;
  critDamage: number;
  doubleChance: number;
  blockChance: number;
  lifesteal: number;
  regen: number;
  /** Extra damage on every fifth attack. */
  fifthAttack: number;
  range: number;
  moveSpeed: number;
}
export interface Lineup {
  fighters: Fighter[];
  /** Power of members whose build isn't known. */
  others: number[];
  /** Clan War Damage and Clan War Health, each level +100%. */
  war: { damage: number; health: number };
}
export interface BrawlOdds {
  /** Shares of all the fights, 0 to 1. */
  win: number;
  lose: number;
  /** Members still standing at the end, on average. */
  left: [ours: number, theirs: number];
}

/** From forgemaster.pro's battle rules. */
const RULES = { seconds: 120, meleeHealth: 2.6, reach: { melee: 0.3, ranged: 7 } };
/** Not published anywhere. Chosen so this agrees with forgemaster.pro's own fight viewer. */
const FIELD = { gap: 10, depth: 20, width: 8, speed: 2, windup: 0.72 };
const TICKS_A_SECOND = 10;

interface Unit {
  damage: number;
  hp: number;
  max: number;
  heal: number;
  wait: number;
  windup: number;
  reach: number;
  step: number;
  of: Pick<Fighter, "critChance" | "critDamage" | "doubleChance" | "blockChance" | "lifesteal" | "fifthAttack">;
  x: number;
  y: number;
  ready: number;
  /** Ticks until the swing under way lands. -1 when there is none. */
  landing: number;
  target: Unit | null;
  hits: number;
}

/** Where only the power is known, a middling melee build of that power. */
const unknown = (power: number): Fighter => ({
  power, damage: power / 12, health: power / 4, ranged: false,
  attackSpeed: 1.1, critChance: 0, critDamage: 0.2, doubleChance: 0.5, blockChance: 0, lifesteal: 0.4, regen: 0, fifthAttack: 0, range: 3, moveSpeed: 1,
});

/** Attacks come in steps of a tenth of a second: 1.7 s with no bonus, 1 s from +66.67%. */
export const ticksBetweenHits = (attackSpeed: number) => Math.floor(15 / (1 + Math.max(0, attackSpeed)) + 1e-9) + 2;

function units({ fighters, others, war }: Lineup, side: 1 | -1, random: () => number): Unit[] {
  const all = [...fighters, ...others.map(unknown)].sort((a, b) => b.power - a.power);
  return all.map((f, i) => {
    const health = f.health * (1 + war.health);
    const max = health * (f.ranged ? 1 : RULES.meleeHealth);
    return {
      damage: f.damage * (1 + war.damage),
      hp: max,
      max,
      heal: (health * f.regen) / TICKS_A_SECOND,
      wait: ticksBetweenHits(f.attackSpeed),
      windup: Math.round((FIELD.windup * TICKS_A_SECOND) / (1 + f.attackSpeed)),
      reach: (f.ranged ? RULES.reach.ranged : RULES.reach.melee) + f.range,
      step: (FIELD.speed * (1 + f.moveSpeed)) / TICKS_A_SECOND,
      of: f,
      // The strongest stand in front.
      x: side * (FIELD.gap / 2 + (i / Math.max(1, all.length)) * FIELD.depth),
      y: (random() - 0.5) * FIELD.width,
      ready: 0,
      landing: -1,
      target: null,
      hits: 0,
    };
  });
}

/** One fight. How many are left on each side. */
export function brawl(ours: Lineup, theirs: Lineup, random: () => number): [ours: number, theirs: number] {
  let sides = [units(ours, -1, random), units(theirs, 1, random)] as [Unit[], Unit[]];
  for (let tick = 0; tick < RULES.seconds * TICKS_A_SECOND && sides[0].length && sides[1].length; tick++) {
    const blows: { by: Unit; on: Unit; damage: number }[] = [];
    sides.forEach((side, s) => {
      const rivals = sides[1 - s]!;
      for (const u of side) {
        if (u.heal) u.hp = Math.min(u.max, u.hp + u.heal);
        if (u.ready > 0) u.ready--;
        if (u.landing > 0) {
          u.landing--;
          continue;
        }
        if (u.landing === 0) {
          u.landing = -1;
          const on = u.target!;
          if (on.hp <= 0) continue;
          u.hits++;
          for (let n = random() < u.of.doubleChance ? 2 : 1; n > 0; n--) {
            const crit = random() < u.of.critChance ? 1 + u.of.critDamage : 1;
            const fifth = n === 1 && u.hits % 5 === 0 ? 1 + u.of.fifthAttack : 1;
            if (random() >= on.of.blockChance) blows.push({ by: u, on, damage: u.damage * crit * fifth });
          }
          continue;
        }
        let near = rivals[0]!;
        let best = Infinity;
        for (const r of rivals) {
          const d = (r.x - u.x) ** 2 + (r.y - u.y) ** 2;
          if (d < best) [best, near] = [d, r];
        }
        const distance = Math.sqrt(best);
        if (distance > u.reach) {
          const part = Math.min(u.step, distance - u.reach + 0.01) / distance;
          u.x += (near.x - u.x) * part;
          u.y += (near.y - u.y) * part;
        } else if (u.ready === 0) {
          u.ready = u.wait;
          u.landing = u.windup;
          u.target = near;
        }
      }
    });
    for (const { by, on, damage } of blows) {
      on.hp -= damage;
      if (by.hp > 0) by.hp = Math.min(by.max, by.hp + damage * by.of.lifesteal);
    }
    sides = [sides[0].filter((u) => u.hp > 0), sides[1].filter((u) => u.hp > 0)];
  }
  return [sides[0].length, sides[1].length];
}

/** The same numbers every time for the same two clans. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Fights it out `fights` times, and lets other work go on in between. */
export async function brawlOdds(ours: Lineup, theirs: Lineup, fights = 200, breathe: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 0))): Promise<BrawlOdds> {
  const random = seeded(20_261_223);
  let [win, lose, a, b] = [0, 0, 0, 0];
  for (let i = 0; i < fights; i++) {
    const [us, them] = brawl(ours, theirs, random);
    if (us > them) win++;
    if (them > us) lose++;
    a += us;
    b += them;
    if (i % 5 === 4) await breathe();
  }
  return { win: win / fights, lose: lose / fights, left: [a / fights, b / fights] };
}
