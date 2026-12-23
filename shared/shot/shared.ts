import type { Rarity } from "../war/data.js";
import type { Box } from "./shape.js";
import type { readTexts, Rgba, Text } from "./text.js";

export type Seen = ReturnType<typeof readTexts>;
/** A number off the screen. When it isn't sure, the page asks the member to look at it. */
export type Read = { value: number; sure: boolean };
/** The game shortens big numbers, as in 109k. */
export type Rounded = Read & { rounded: boolean; shown: string };

export const center = (b: Box) => b.x + b.w / 2;
export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
export const sure = (t: Pick<Text, "letters" | "torn">) => !t.torn && t.letters.every((l) => !/[\d/.kmb]/.test(l.char) || (l.off < 0.21 && l.lead > 0.025));

/** Colors seen on real screenshots. The others are the ones players describe, so what depends on them is marked to check. */
export const SEEN = new Set<Rarity>(["common", "rare", "epic", "legendary"]);
function hueRarity(r: number, g: number, b: number): Rarity | null {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 120) return null;
  if (max - min < 24) return "common";
  // Backgrounds are pale and bright. The drawings on them are often the same hue, but darker.
  if (max < 225) return null;
  const hue = 60 * (max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4);
  if (hue < 12 || hue > 340) return "ultimate";
  if (hue > 18 && hue < 42) return "heroic";
  if (hue > 50 && hue < 70) return "legendary";
  if (hue > 74 && hue < 105) return "eternal";
  if (hue > 128 && hue < 160) return "epic";
  if (hue > 180 && hue < 215) return "rare";
  if (hue > 219 && hue < 245) return "infinite";
  if (hue > 255 && hue < 315) return "mythic";
  return null;
}

/** The background color most of these points are on. */
export function edgeRarity({ width, height, data }: Rgba, points: [number, number][]): Rarity | null {
  const votes = new Map<Rarity, number>();
  let total = 0;
  for (const point of points) {
    const [x, y] = point.map(Math.round) as [number, number];
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const i = (y * width + x) * 4;
    const rarity = hueRarity(data[i]!, data[i + 1]!, data[i + 2]!);
    total++;
    if (rarity) votes.set(rarity, (votes.get(rarity) ?? 0) + 1);
  }
  const [best] = [...votes].sort((a, b) => b[1] - a[1]);
  const colored = [...votes.values()].reduce((sum, n) => sum + n, 0);
  return best && best[1] > total * 0.12 && best[1] > colored * 0.6 ? best[0] : null;
}

/** A number the game may have shortened, off the end of a text. */
export function amount(t: Text): Rounded | null {
  const match = t.text.match(/(\d+(?:\.\d+)?)([kmb]?)$/);
  if (!match) return null;
  const value = Math.round(Number(match[1]) * { "": 1, k: 1e3, m: 1e6, b: 1e9 }[match[2]!]!);
  // The game shows three digits before a k or m. Any other number of them means one was missed.
  const digits = match[1]!.replace(".", "").length;
  const whole = match[2] ? digits === 3 : value < 10_000;
  return { value, shown: match[0], rounded: match[2] !== "", sure: whole && sure(t) && !t.letters.slice(-digits).some((l, i) => i > 0 && l.wide) };
}
/** The biggest number in one part of the picture. */
export function amountIn(texts: Text[], where: (t: Text) => boolean): Rounded | null {
  const [best] = texts.filter((t) => where(t) && /\d[kmb]?$/.test(t.text)).sort((a, b) => b.h * b.w - a.h * a.w);
  return best ? amount(best) : null;
}

/** The price under "Summon x5", turned into the price of `per` summons. */
export function readPrice(texts: Text[], per: number, min: number, max: number): Read | null {
  for (const summon of texts) {
    const times = Number(summon.text.match(/x(\d+)$/)?.[1]);
    if (!times) continue;
    const price = texts.find((t) => /^\d+$/.test(t.text) && t.y > summon.y + summon.h * 0.8 && t.y < summon.y + summon.h * 2.6 && center(t) > summon.x && center(t) < summon.x + summon.w);
    const value = price && (Number(price.text) * per) / times;
    // One summon can cost a part of a ticket less than the price shown, so only whole results count.
    if (value && Number.isInteger(value) && value >= min && value <= max) return { value, sure: sure(price) };
  }
  return null;
}
