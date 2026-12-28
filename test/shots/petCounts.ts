/**
 * Draws a stand-in for the window that Upgrade opens on a pet, out of plain shapes and the letters in shared/shot/glyphs.ts.
 * Numbers can be anything, so the tests can try many. It needs no browser, unlike make.ts.
 */
import { GLYPHS } from "../../shared/shot/glyphs.js";
import { GRID_H, GRID_W } from "../../shared/shot/shape.js";
import type { Rgba } from "../../shared/shot/text.js";
import type { Rarity } from "../../shared/war/data.js";

type Color = [number, number, number];
/** A selected tier's button is pale. Ultimate and Mythic haven't been seen, so those are guesses. */
const PALE: Partial<Record<Rarity, Color>> = { common: [249, 249, 249], rare: [210, 240, 255], epic: [210, 255, 218], legendary: [254, 255, 210], ultimate: [255, 214, 214], mythic: [245, 214, 255] };
export type Tier = [rarity: Rarity, count: number | null];
export type Drawing = { tiers: Tier[]; selected?: number; /** The dark title behind the window. */ title?: string; /** A paw has four toes. */ toes?: number; width?: number };

export function drawPetCounts({ tiers, selected, title = "Pets", toes = 4, width = 1206 }: Drawing): Rgba {
  const u = width / 1206;
  const height = Math.round(2622 * u);
  const data = new Uint8Array(width * height * 4).fill(255);
  const dot = (x: number, y: number, [r, g, b]: Color, part = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height || part <= 0) return;
    const i = (y * width + x) * 4;
    [r, g, b].forEach((v, c) => (data[i + c] = Math.round(data[i + c]! * (1 - part) + v * part)));
  };
  /** Rounded box around a middle. With a radius of half its size it's a circle. */
  const box = (cx: number, cy: number, w: number, h: number, radius: number, color: Color) => {
    for (let y = Math.floor((cy - h / 2) * u); y <= (cy + h / 2) * u; y++)
      for (let x = Math.floor((cx - w / 2) * u); x <= (cx + w / 2) * u; x++) {
        const dx = Math.max(0, Math.abs((x + 0.5) / u - cx) - w / 2 + radius);
        const dy = Math.max(0, Math.abs((y + 0.5) / u - cy) - h / 2 + radius);
        dot(x, y, color, Math.min(1, Math.max(0, (radius - Math.hypot(dx, dy)) * u + 0.5)));
      }
  };
  const glyph = (char: string) => GLYPHS.filter(([c]) => c === char).map(([, ratio, grid]) => ({ ratio, grid: Uint8Array.from(atob(grid), (c) => c.charCodeAt(0)) }))[1]!;
  /** Letters with their top left at x, y. Small ones like "e" stand on the same line. */
  const text = (x: number, y: number, h: number, words: string, color: Color, grow = 0) => {
    let left = x;
    for (const char of words) {
      if (char === " ") {
        left += h * 0.35;
        continue;
      }
      const { ratio, grid } = glyph(char);
      const tall = h * (char === "e" || char === "s" ? 0.75 : 1);
      const w = tall * ratio;
      const top = y + h - tall;
      const at = (px: number, py: number) => {
        const [gx, gy] = [Math.floor(((px - left) / w) * GRID_W), Math.floor(((py - top) / tall) * GRID_H)];
        return gx >= 0 && gy >= 0 && gx < GRID_W && gy < GRID_H ? grid[gy * GRID_W + gx]! / 255 : 0;
      };
      for (let py = Math.floor((top - grow) * u); py <= (top + tall + grow) * u; py++)
        for (let px = Math.floor((left - grow) * u); px <= (left + w + grow) * u; px++) {
          let part = 0;
          for (const ax of [0.125, 0.375, 0.625, 0.875])
            for (const ay of [0.125, 0.375, 0.625, 0.875]) {
              const [sx, sy] = [(px + ax) / u, (py + ay) / u];
              part += grow ? Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => at(sx + Math.cos((n * Math.PI) / 4) * grow, sy + Math.sin((n * Math.PI) / 4) * grow)), at(sx, sy)) : at(sx, sy);
            }
          dot(px, py, color, part / 16);
        }
      left += w + h * 0.07;
    }
    return left - h * 0.07 - x;
  };

  // The tab behind it is there, but very dark.
  box(603, 1311, 1210, 2626, 1, [25, 25, 25]);
  text(540, 258, 46, title, [0, 0, 0], 5);
  text(540, 258, 46, title, [25, 25, 25]);
  box(603, 1352, 1090, 2028, 12, [0, 0, 0]);
  box(603, 1352, 1080, 2018, 10, [255, 255, 255]);
  box(603, 646, 1026, 552, 12, [0, 0, 0]);
  box(603, 646, 1016, 542, 10, [220, 220, 220]);
  text(131, 825, 29, `${selected ?? tiers.reduce((sum, [, n]) => sum + (n ?? 0), 0)} Seleeted`, [0, 0, 0]);
  tiers.forEach(([rarity, count], n) => {
    const x = 603 + (n - (tiers.length - 1) / 2) * 117;
    const face = PALE[rarity]!;
    const paw = face.map((v) => v * 0.73) as Color;
    box(x, 1021, 95, 106, 20, [203, 203, 203]);
    box(x, 1021, 84, 95, 15, face.map((v) => v * 0.88) as Color);
    box(x, 1012, 84, 79, 14, face);
    box(x, 1027, 38, 26, 12, paw);
    [[-30, -5], [-14, -20], [7, -22], [27, -9]].slice(0, toes).forEach(([dx, dy]) => box(x + dx!, 1012 + dy!, 18, 20, 9, paw));
    if (count === null) return;
    box(x + 42.5, 1069.5, 43, 41, 20.5, [0, 0, 0]);
    box(x + 42.5, 1069.5, 35, 33, 16.5, [255, 255, 255]);
    const w = [...String(count)].reduce((sum, c) => sum + glyph(c).ratio * 17 + 17 * 0.07, -17 * 0.07);
    text(x + 42.5 - w / 2, 1061, 17, String(count), [0, 0, 0]);
  });
  for (let n = 0; n < 20; n++) box(200 + (n % 5) * 201, 1302 + Math.floor(n / 5) * 224, 144, 144, 16, [140, 255, 166]);
  return { width, height, data };
}
