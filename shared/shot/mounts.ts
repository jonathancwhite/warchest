import type { Rarity } from "../war/data.js";
import type { Box } from "./shape.js";
import { center, edgeRarity, median, SEEN } from "./shared.js";
import { patches, whiteness, type Rgba, type Text } from "./text.js";

export type MountCount = {
  /** Mounts to merge, by rarity. The equipped one isn't in here. */
  spare: Partial<Record<Rarity, number>>;
  equipped: number;
  /** Tiles in a color that isn't known. */
  unknown: number;
  /** False when the list may go on outside the picture. */
  complete: boolean;
  sure: boolean;
};

const middle = (b: Box) => b.y + b.h / 2;
const holds = (a: Box, b: Box) => a !== b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

/**
 * Counts the tiles in the Mounts window. Each one has a dark outline on a white window, so it is a patch of its own.
 * `winders` is the amount above the list.
 */
export function countMounts(picture: Rgba, numbers: Text[], title: Text, winders?: Text): MountCount | null {
  const { width, height } = picture;
  const from = Math.round(title.y + title.h);
  const part = { width, height: height - from, data: picture.data.subarray(from * width * 4) };
  const { grey } = whiteness(part);
  for (let i = 0; i < grey.length; i++) grey[i] = 255 - grey[i]!;
  const all = patches({ width, height: part.height, grey }, width * 0.26, 55).map((p) => ({ ...p, y: p.y + from }));
  const around = (t?: Text) => t && all.find((p) => p.w > t.w && p.x < center(t) && p.x + p.w > center(t) && p.y < middle(t) && p.y + p.h > middle(t) && p.h > t.h);

  const summon = numbers.find((t) => /x\d+$/.test(t.text) && t.y > title.y + title.h * 5 && Math.abs(center(t) - width / 2) < width * 0.2);
  const button = around(summon);
  const pill = around(winders);
  const top = pill ? pill.y + pill.h : title.y + title.h * 2.6;
  const bottom = button?.y ?? summon?.y ?? height;
  const list = all.filter((p) => p.y + p.h > top + 4 && p.y < bottom - 2 && p !== pill && p !== button);
  const outer = list.filter((p) => !list.some((other) => holds(other, p)));

  // A tile is square, and its level hangs a little below it.
  const square = outer.filter((p) => p.w > width * 0.06 && p.w < width * 0.2 && p.h > p.w * 0.85 && p.h < p.w * 1.45);
  const size = median(square.map((p) => p.w));
  // "Equipped" makes its tile wider.
  const tiles = square.filter((p) => p.w > size * 0.88 && p.w < size * 1.3);
  if (!tiles.length) return null;

  const equipped = tiles.map((p) => isEquipped(picture, p, size));
  const spare: MountCount["spare"] = {};
  let unknown = 0;
  tiles.forEach((p, i) => {
    if (equipped[i]) return;
    const rarity = edgeRarity(picture, inside(p, size));
    if (rarity) spare[rarity] = (spare[rarity] ?? 0) + 1;
    else unknown++;
  });

  const levels = numbers.filter((t) => /[Lv.]\d{1,3}$/.test(t.text) && t.y > top && t.y < bottom);
  const named = tiles.filter((p) => levels.some((l) => Math.abs(center(l) - center(p)) < size * 0.3 && middle(l) > p.y + size * 0.8 && middle(l) < p.y + size * 1.4));
  const count = equipped.filter(Boolean).length;
  return {
    spare,
    equipped: count,
    unknown,
    complete: Boolean(button && winders) && whole(tiles, outer, size, width, middle(winders ?? title), bottom),
    sure: unknown === 0 && count <= 1 && levels.length === tiles.length && named.length === tiles.length && Object.keys(spare).every((r) => SEEN.has(r as Rarity)),
  };
}

/** Whether the first and last rows are both in the picture. */
function whole(tiles: Box[], outer: Box[], size: number, width: number, winders: number, bottom: number): boolean {
  const first = Math.min(...tiles.map((p) => p.y));
  const last = Math.max(...tiles.map((p) => p.y));
  // At the top of the list, the first row is always this far under the winders.
  if (Math.abs(first - winders - size * 0.57) > size * 0.12) return false;
  // Part of a tile, or of a level with no tile above it, is a row that the edge of the list cuts off.
  const cut = outer.some((p) => !tiles.includes(p) && p.w > size * 0.12 && p.h > size * 0.04 && !tiles.some((t) => Math.abs(center(t) - center(p)) < size * 0.7 && p.y > t.y - size * 0.2 && p.y < t.y + size * 1.35));
  if (cut) return false;
  // Rows fill from the left, so a gap at the right end is the end of the list.
  const right = Math.max(...tiles.filter((p) => p.y > last - size * 0.3).map(center));
  const left = Math.min(...tiles.map(center));
  if (right < width - left - size * 0.7) return true;
  // After a full row, there has to be room for another one that isn't there.
  return last + size * 3.1 < bottom;
}

/** The color shows along the sides near the corners, which no drawing covers. */
function inside({ x, y, w }: Box, size: number): [number, number][] {
  const points: [number, number][] = [];
  for (const inset of [0.07, 0.1, 0.13])
    for (let along = 0.16; along <= 0.84; along += 0.04) {
      if (along < 0.32 || along > 0.68) for (const side of [x + size * inset, x + w - size * inset]) points.push([side, y + size * along]);
      points.push([x + size * along, y + size * inset]);
    }
  return points;
}

/** "Equipped" is a dark bar across the tile that sticks out at both sides. */
function isEquipped({ width, data }: Rgba, { x, y, w }: Box, size: number): boolean {
  const at = (px: number, py: number) => (Math.round(py) * width + Math.round(px)) * 4;
  const dark = (i: number) => Math.max(data[i]!, data[i + 1]!, data[i + 2]!) < 140;
  const white = (i: number) => Math.min(data[i]!, data[i + 1]!, data[i + 2]!) > 200;
  // Above the bar, the tile's own sides are further in.
  const step = Math.max(1, w * 0.02);
  if (![0.2, 0.24].every((part) => white(at(x + step - 1, y + size * part)) && white(at(x + w - step, y + size * part)))) return false;
  let bars = 0;
  for (let part = 0.3; part <= 0.7; part += 0.01) {
    let n = 0;
    for (let k = 0; k < 50; k++) if (dark(at(x + w * (0.05 + (0.9 * k) / 49), y + size * part))) n++;
    if (n >= 46) bars++;
  }
  return bars >= 2;
}
