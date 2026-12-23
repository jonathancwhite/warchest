import { COSTS, MAX_SKILL_LEVEL, skillCost, SKILLS, type Rarity, type SkillKey } from "../war/data.js";
import type { Resources } from "../war/resources.js";
import type { Box } from "./shape.js";
import { amountIn, center, edgeRarity, median, readPrice, sure, SEEN, type Read, type Rounded, type Seen } from "./shared.js";
import type { Rgba, Text } from "./text.js";

export type SkillRead = {
  /** Where its icon is, to show beside the numbers. */
  icon: Box;
  rarity: Rarity | null;
  /** Null when the picture alone can't tell which skill of its rarity it is. */
  key: SkillKey | null;
  keySure: boolean;
  level: Read | null;
  copies: Read | null;
};
export type SkillsShot = {
  skills: SkillRead[];
  /** What the game says at the top: skills owned. */
  owned: number | null;
  tickets: Rounded | null;
  ticketsPer5: Read | null;
};

/**
 * Reads the game's Skills tab. It looks for copies over price ("43/7") with a level right above, wherever they are,
 * so phones of any shape work. Returns null when the picture isn't that tab.
 */
export function readSkills(picture: Rgba, seen: Seen, saved?: Resources["ownedSkills"]): SkillsShot | null {
  const { numbers: texts } = seen;

  type Tile = { level: Text | null; bar: Text | null };
  const levels = texts.flatMap((t) => (/(^|[Lv.])\d{1,3}$/.test(t.text) && !/[/kmxS]/.test(t.text) ? [t] : []));
  const above = (bar: Text) =>
    levels.filter((l) => l.y < bar.y && bar.y - (l.y + l.h) < bar.h * 2.2 && Math.abs(center(l) - center(bar)) < bar.h * 1.6).sort((a, b) => b.h - a.h || b.y - a.y)[0] ?? null;
  const tiles: Tile[] = texts
    .filter((t) => /^\d+\/[2-8]$/.test(t.text))
    .map((bar) => ({ bar, level: above(bar) }));
  if (tiles.length === 0) return null;
  // Text is the same size on every tile. The equipped skills lower down repeat a level in smaller letters.
  const size = median(tiles.flatMap((t) => (t.level ? [t.level.h] : [])));
  for (const level of levels) {
    if (/[Lv]/.test(level.text) && Math.abs(level.h - size) < size * 0.12 && !tiles.some((t) => t.level === level)) tiles.push({ level, bar: null });
  }
  const top = (t: Tile) => (t.level ? t.level.y : t.bar!.y - size * 2);
  tiles.sort((a, b) => (Math.abs(top(a) - top(b)) < size ? center(a.level ?? a.bar!) - center(b.level ?? b.bar!) : top(a) - top(b)));

  const skills = tiles.map(({ level, bar }): SkillRead => {
    const x = center(bar ?? level!);
    const y = top({ level, bar }) - size * 1.75;
    const icon = { x: Math.round(x - size * 2.7), y: Math.round(y - size * 2.7), w: Math.round(size * 5.4), h: Math.round(size * 5.4) };
    const lv = level && Number(level.text.match(/\d+$/)![0]);
    const [copies, price] = bar ? bar.text.split("/").map(Number) : [];
    // Both lines are centered on the tile, so a lost letter shows as a shift. The price has to be the one for the level.
    const centered = !level || !bar || !/^L/.test(level.text) || Math.abs(center(level) - center(bar)) < size * 0.16;
    const agrees = lv !== null && price === skillCost(lv) && centered;
    return {
      icon,
      rarity: edgeRarity(picture, circle(x, y, size * 2.05)),
      key: null,
      keySure: false,
      level: lv && lv <= MAX_SKILL_LEVEL ? { value: lv, sure: agrees && sure(level!) } : null,
      copies: bar ? { value: copies!, sure: agrees && sure(bar) } : null,
    };
  });
  nameSkills(skills, saved);

  const first = Math.min(...tiles.map(top));
  const header = texts.map((t) => (t.y < first ? t.text.match(/(\d{1,2})\/(18|27)$/) : null)).find(Boolean);
  return { skills, owned: header ? Number(header[1]) : null, tickets: amountIn(texts, (t) => t.y < first && t.x + t.w < picture.width * 0.36), ticketsPer5: readPrice(texts, 5, 50, COSTS.ticketsPer5Skills) };
}

/** Along the left and lower right edge, where neither the arrow, the label nor "Equipped" covers the color. */
function circle(x: number, y: number, radius: number) {
  const points: [number, number][] = [];
  for (let degrees = 95; degrees <= 355; degrees += 3) {
    if (degrees > 235 && degrees < 305) continue;
    for (const reach of [0.8, 0.9, 1, 1.08]) {
      const angle = (degrees * Math.PI) / 180;
      points.push([x + Math.cos(angle) * radius * reach, y - Math.sin(angle) * radius * reach]);
    }
  }
  return points;
}

/** Three skills of a rarity are all of them, in the game's own order. With fewer, only earlier numbers can say which. */
function nameSkills(skills: SkillRead[], saved?: Resources["ownedSkills"]) {
  for (const rarity of new Set(skills.map((s) => s.rarity))) {
    if (!rarity) continue;
    const here = skills.filter((s) => s.rarity === rarity);
    const all = SKILLS.filter((s) => s.rarity === rarity);
    const before = all.filter((s) => saved && saved[s.key].level !== null);
    const names = here.length === all.length ? all : here.length === before.length ? before : null;
    if (names) here.forEach((s, i) => ((s.key = names[i]!.key), (s.keySure = names === all && SEEN.has(rarity))));
  }
}
