import { RARITIES, type Rarity } from "../war/data.js";
import { GLYPHS } from "./glyphs.js";
import { GRID_H, GRID_W, shape, type Box, type Grey } from "./shape.js";
import { center, edgeRarity, SEEN, sure as clear, type Read } from "./shared.js";
import { patches, readDark, readTexts, whiteness, type Rgba } from "./text.js";

/**
 * The window that opens with Upgrade on a pet. Every tier has a button with a paw, and once it's tapped,
 * a small round badge with how many pets of it are selected. Pets that are equipped or locked can't be
 * selected, and the one being upgraded isn't in the list, so the badges hold just the pets to merge.
 * Selecting doesn't stop when the pet would reach the top level (docs/research.md).
 */
export type PetCount = {
  /** Only the tiers with a number that could be read. */
  counts: Partial<Record<Rarity, number>>;
  /** Tiers with a button but no number that could be read. */
  untapped: Rarity[];
  /** Numbers on a button in a color that isn't known. */
  unknown: number[];
  /** "262 Selected". The badges have to add up to it. */
  selected: Read | null;
  sure: boolean;
};
type Button = { x: number; y: number; d: number };

export function readPetCounts(picture: Rgba): PetCount | null {
  const { width, height } = picture;
  const dark = darkness(picture);
  const rings = patches(dark, width * 0.07, 150).filter((p) => p.w > width * 0.02 && Math.abs(p.w / p.h - 1) < 0.15 && isRing(dark, p));
  const badges = rings.map((p) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2, d: (p.w + p.h) / 2 })).filter((b) => hasPaw(picture, b));
  const [first] = badges;
  if (!first) return null;
  const title = dimTitle(picture);
  if (/^Mou?n?ts$/.test(title)) return null;

  const row = badges.filter((b) => Math.abs(b.y - first.y) < first.d * 0.3 && Math.abs(b.d - first.d) < first.d * 0.15).sort((a, b) => a.x - b.x);
  const selected = readSelected(picture, first);
  const read = row.map((b) => readBadge(dark, b));
  const [best, next] = together(read.filter((r) => r.length), selected?.value);
  if (!best) return null;

  const out: PetCount = { counts: {}, untapped: [], unknown: [], selected, sure: true };
  const tiers: (Rarity | null)[] = [];
  const values = [...best.values];
  for (const button of [...row, ...bare(picture, row)].sort((a, b) => a.x - b.x)) {
    const rarity = edgeRarity(picture, face(button));
    const count = read[row.indexOf(button)]?.length ? values.shift()! : null;
    tiers.push(rarity);
    if (count === null) {
      if (rarity) out.untapped.push(rarity);
    } else if (rarity && !(rarity in out.counts)) out.counts[rarity] = count;
    else out.unknown.push(count);
  }
  // Common comes first and every next tier is a better one, so any other order is a color taken for another.
  const order = tiers.map((t) => (t ? RARITIES.indexOf(t) : -1));
  const inOrder = order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1]!));
  // Two ways to reach the same total, both about as likely, leave it open which it is.
  const only = !next || next.cost - best.cost > CLOSE / 4;
  out.sure &&= row.length === badges.length && title === "Pets" && inOrder && tiers.every((t) => t && SEEN.has(t)) && only && best.values.reduce((a, b) => a + b, 0) === selected?.value;
  return out;
}

type Guess = { value: number; cost: number };
/** Guesses this much worse than the best one are still worth a look. */
const CLOSE = 0.02;
/** One guess for each badge: those that add up to the total, or the best of each when none do. */
function together(read: Guess[][], total?: number): { values: number[]; cost: number }[] {
  if (!read.length) return [];
  let ways = [{ values: [] as number[], cost: 0 }];
  for (const guesses of read) ways = ways.flatMap((w) => guesses.map((g) => ({ values: [...w.values, g.value], cost: w.cost + g.cost - guesses[0]!.cost }))).sort((a, b) => a.cost - b.cost).slice(0, 400);
  const fits = ways.filter((w) => w.values.reduce((a, b) => a + b, 0) === total);
  return fits.length ? fits : ways.slice(0, 1);
}

/** The brightest channel, turned around: black is 255 and every color is close to 0. */
function darkness({ width, height, data }: Rgba): Grey {
  const grey = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4) grey[i] = 255 - Math.max(data[p]!, data[p + 1]!, data[p + 2]!);
  return { width, height, grey };
}

/** A black circle, white inside above and below its number. */
function isRing({ width, grey }: Grey, { x, y, w, h }: Box): boolean {
  const at = (angle: number, reach: number) => grey[Math.round(y + (h - 1) / 2 + (Math.sin(angle) * reach * h) / 2) * width + Math.round(x + (w - 1) / 2 + (Math.cos(angle) * reach * w) / 2)]!;
  let on = 0;
  for (let i = 0; i < 48; i++) if (Math.max(...[0.86, 0.91, 0.96].map((reach) => at((i * Math.PI) / 24, reach))) > 128) on++;
  if (on < 46) return false;
  return [-0.7, -0.5, -0.3, 0.3, 0.5, 0.7].every((turn) => at(turn * Math.PI, 0.68) < 90);
}

/** Where a button's middle is, seen from its badge. All in badge widths. */
const LEFT = 0.99;
const UP = 1.34;
/** From one button to the next. */
const STEP = 2.72;

/** Points in the corners and along the top of a button, which the paw doesn't cover. */
function face({ x, y, d }: Button): [number, number][] {
  const points: [number, number][] = [];
  for (let across = -0.6; across <= 0.6; across += 0.1) for (const up of [0.8, 0.74]) points.push([x + (across - LEFT) * d, y - (UP + up) * d]);
  for (const side of [-0.87, 0.87]) for (let up = -0.2; up <= 0.6; up += 0.1) points.push([x + (side - LEFT) * d, y - (UP + up) * d]);
  return points;
}

/** Four toes over one big pad. Other windows of the game have buttons with badges too. */
function hasPaw({ width, height, data }: Rgba, button: Button): boolean {
  const { x, y, d } = button;
  const half = Math.round(d * 0.8);
  const [x0, y0, size] = [Math.round(x - LEFT * d) - half, Math.round(y - UP * d) - half, half * 2];
  if (x0 < 0 || y0 < 0 || x0 + size > width || y0 + size > height) return false;
  const light = (px: number, py: number) => {
    const i = (Math.round(py) * width + Math.round(px)) * 4;
    return (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
  };
  const lights = face(button).filter(([px, py]) => px >= 0 && py >= 0 && px < width && py < height).map(([px, py]) => light(px, py)).sort((a, b) => a - b);
  const level = lights[Math.floor(lights.length / 2)] ?? 0;
  if (level < 90) return false;
  const grey = new Uint8Array(size * size);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) grey[py * size + px] = light(x0 + px, y0 + py) < level * 0.85 ? 255 : 0;
  const parts = patches({ width: size, height: size, grey }, size, 128).filter((p) => p.area > d * d * 0.02).sort((a, b) => b.area - a.area);
  const [pad, ...toes] = parts;
  return toes.length === 4 && pad!.area > toes[0]!.area * 1.5 && toes.every((t) => t.y + t.h / 2 < pad!.y + pad!.h / 2 && t.area > toes[0]!.area * 0.4);
}

/** Buttons in the same row without a badge. */
function bare(picture: Rgba, row: Button[]): Button[] {
  const { width, height, data } = picture;
  const gaps = row.slice(1).map((b, i) => b.x - row[i]!.x);
  const { x, y, d } = row[0]!;
  const guess = Math.min(...gaps, Infinity);
  const step = guess < d * STEP * 1.2 ? guess : d * STEP;
  const isButton = (b: Button) => {
    let filled = 0;
    let total = 0;
    for (let up = -0.9; up <= 0.9; up += 0.15)
      for (let across = -0.9; across <= 0.9; across += 0.15) {
        const [px, py] = [Math.round(b.x + (across - LEFT) * d), Math.round(b.y - (UP + up) * d)];
        if (px < 0 || py < 0 || px >= width || py >= height) return false;
        const i = (py * width + px) * 4;
        total++;
        if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!) < 240) filled++;
      }
    return filled > total * 0.25 && edgeRarity(picture, face(b)) !== null;
  };
  const found: Button[] = [];
  for (const way of [-1, 1])
    for (let n = 1; n < RARITIES.length; n++) {
      const at = x + way * n * step;
      if (row.some((b) => Math.abs(b.x - at) < step * 0.4)) continue;
      if (!isButton({ x: at, y, d })) break;
      found.push({ x: at, y, d });
    }
  return found;
}

/** The title of the screen behind the window. It's there, only very dark. */
function dimTitle({ width, height, data }: Rgba): string {
  const [x0, w, h] = [Math.round(width * 0.3), Math.round(width * 0.4), Math.round(height * 0.25)];
  const part = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) part.set(data.subarray((y * width + x0) * 4, (y * width + x0 + w) * 4), y * w * 4);
  const image = whiteness({ width: w, height: h, data: part });
  const DIM = 90;
  const often = new Array<number>(DIM).fill(0);
  for (const v of image.grey) if (v < DIM) often[v]!++;
  // The game's own title color is almost the same as the backdrop's, and there is more of that than of anything else.
  const top = often.reduce((best, n, v) => (v > 10 && n > often[best]! ? v : best), 10);
  image.grey.forEach((v, i) => (image.grey[i] = v < DIM ? Math.min(255, Math.round((v * 255) / top)) : 0));
  return readTexts(image, 150, width).words.find((t) => /^(Pets|Mou?n?ts)$/.test(t.text) && Math.abs(center(t) - w / 2) < width * 0.1)?.text ?? "";
}

/** The number before "Selected", black on grey, over the buttons and to the left. */
function readSelected(picture: Rgba, { y, d }: Button): Read | null {
  const line = readDark(picture, { x: 0, y: y - d * 7.5, w: picture.width * 0.48, h: d * 4 }).sort((a, b) => a.x - b.x)[0];
  if (!line) return null;
  // A space ends the number.
  const end = line.letters.findIndex((l, i) => i > 0 && l.x - (line.letters[i - 1]!.x + line.letters[i - 1]!.w) > l.h * 0.25);
  const letters = end < 0 ? line.letters : line.letters.slice(0, end);
  const text = letters.map((l) => l.char).join("");
  return /^\d{1,5}$/.test(text) ? { value: Number(text), sure: clear({ letters, torn: false }) } : null;
}

const DIGITS = GLYPHS.filter(([char]) => /\d/.test(char)).map(([char, ratio, grid]) => {
  const w = Math.round(ratio * GRID_H);
  const grey = Uint8Array.from(atob(grid), (c) => c.charCodeAt(0));
  // Stretched back to its own width, column by column.
  const columns = Array.from({ length: w }, (_, x) => {
    const at = ((x + 0.5) * GRID_W) / w - 0.5;
    const [a, b] = [Math.max(0, Math.floor(at)), Math.min(GRID_W - 1, Math.floor(at) + 1)];
    const part = Math.min(1, Math.max(0, at - a));
    return Uint8Array.from({ length: GRID_H }, (_, y) => grey[y * GRID_W + a]! * (1 - part) + grey[y * GRID_W + b]! * part);
  });
  return { char, w, columns };
});

/**
 * The number in a badge. Three digits touch each other and the circle around them, so they can't be taken apart first.
 * Instead every row of digits is laid over the badge, and the one that leaves the least unexplained wins.
 * What lies under the circle doesn't count, so an 8 there can pass for a 3. All close guesses come back, best first.
 */
export function readBadge(dark: Grey, { x, y, d }: Button): Guess[] {
  const inner = d * 0.375;
  const rows = [];
  for (let py = Math.ceil(y - inner); py <= y + inner; py++) {
    let most = 0;
    for (let px = Math.ceil(x - inner); px <= x + inner; px++) if (Math.hypot(px - x, py - y) < inner) most = Math.max(most, dark.grey[py * dark.width + px]!);
    if (most > 128) rows.push(py);
  }
  if (!rows.length) return [];
  const [top, bottom] = [rows[0]!, rows.at(-1)! + 1];
  if (bottom - top < d * 0.3 || bottom - top > d * 0.52) return [];
  const costs = new Map<number, number>();
  for (const up of [-0.5, 0, 0.5])
    for (const down of [-0.5, 0, 0.5])
      for (const { value, cost } of overlay(dark, { x, y, d }, top + up, bottom + down)) costs.set(value, Math.min(cost, costs.get(value) ?? Infinity));
  const guesses = [...costs].map(([value, cost]) => ({ value, cost })).sort((a, b) => a.cost - b.cost);
  return guesses[0] && guesses[0].cost < 0.2 ? guesses.filter((g) => g.cost < guesses[0]!.cost + CLOSE) : [];
}

function overlay(dark: Grey, { x, y, d }: Button, top: number, bottom: number): Guess[] {
  // As many rows as the letters are saved in, and columns to match. Four digits stick out of the circle.
  const scale = GRID_H / (bottom - top);
  const width = Math.round(d * 1.4 * scale);
  const left = x - d * 0.7;
  const ink: Uint8Array[] = [];
  const counts: Uint8Array[] = [];
  // `shape` squeezes any box to 16 columns, so the badge goes through it in slices.
  for (let from = 0; from < width; from += GRID_W) {
    const slice = shape(dark, { x: left + from / scale, y: top, w: GRID_W / scale, h: bottom - top });
    for (let c = 0; c < GRID_W && from + c < width; c++) {
      const away = Array.from({ length: GRID_H }, (_, r) => Math.hypot(left + (from + c + 0.5) / scale - x, top + (r + 0.5) / scale - y) / d);
      // Past the circle is the button, which isn't quite white.
      ink.push(Uint8Array.from(away, (far, r) => (far > 0.5 && slice[r * GRID_W + c]! < 110 ? 0 : slice[r * GRID_W + c]!)));
      counts.push(Uint8Array.from(away, (far) => (far < 0.385 || far > 0.54 ? 1 : 0)));
    }
  }
  const column = (at: number, letter?: Uint8Array) => {
    let sum = 0;
    for (let r = 0; r < GRID_H; r++) if (counts[at]![r]) sum += Math.abs(ink[at]![r]! - (letter ? letter[r]! : 0));
    return sum;
  };
  const empty = ink.map((_, at) => column(at));
  type Way = { text: string; cost: number; /** Empty columns since the last digit. */ gap: number; start: number };
  const ways: Way[][] = Array.from({ length: width + 1 }, () => []);
  ways[0] = [{ text: "", cost: 0, gap: 0, start: 0 }];
  const add = (at: number, way: Way) => {
    const list = ways[at]!;
    const same = list.findIndex((o) => o.text === way.text);
    if (same >= 0) {
      if (way.cost < list[same]!.cost) list[same] = way;
    } else list.push(way);
  };
  for (let at = 0; at < width; at++) {
    const here = ways[at]!.sort((a, b) => a.cost - b.cost).slice(0, 6);
    for (const way of here) add(at + 1, { ...way, cost: way.cost + empty[at]!, gap: way.gap + 1 });
    for (const { char, w, columns } of DIGITS) {
      if (at + w > width) continue;
      let cost = 0;
      for (let c = 0; c < w; c++) cost += column(at + c, columns[c]);
      for (const way of here) if (way.text.length < 4 && (!way.text || way.gap <= 5)) add(at + w, { text: way.text + char, cost: way.cost + cost, gap: 0, start: way.text ? way.start : at });
    }
  }
  // The number sits in the middle of its badge. That tells a 1 half under the circle from a wider digit.
  const aside = (w: Way) => Math.max(0, Math.abs(w.start - w.gap) - 1) * GRID_H * 40;
  const all = counts.reduce((sum, c) => sum + c.reduce((a, b) => a + b, 0), 0) * 255;
  return ways[width]!.filter((w) => w.text && !/^0\d/.test(w.text)).map((w) => ({ value: Number(w.text), cost: (w.cost + aside(w)) / all }));
}
