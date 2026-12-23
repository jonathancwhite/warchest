import { GLYPHS } from "./glyphs.js";
import { LETTERS, NUMBERS, shape, TIMES, type Box, type Grey } from "./shape.js";

export type Rgba = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export type Letter = Box & { char: string; /** 0 is a perfect match. */ off: number; /** How much worse the next best letter is. */ lead: number; /** A wide, empty space comes before it. */ wide?: boolean };
export type Text = Box & { text: string; letters: Letter[]; /** Something of the same size right beside it couldn't be read. */ torn: boolean };

const TEMPLATES = GLYPHS.map(([char, ratio, grid]) => ({ char, ratio, grid: Uint8Array.from(atob(grid), (c) => c.charCodeAt(0)) }));
/** Letters further off than this aren't letters. */
const MAX_OFF = 0.26;

/** The darkest channel. White letters stay bright, and every color around them goes dark. */
export function whiteness({ width, height, data }: Rgba): Grey {
  const grey = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4) grey[i] = Math.min(data[p]!, data[p + 1]!, data[p + 2]!);
  return { width, height, grey };
}

/** Every separate patch at least this bright, as a box with its size in pixels. */
export function patches({ width, height, grey }: Grey, maxHeight: number, cut: number): (Box & { area: number })[] {
  const seen = new Uint8Array(grey.length);
  const stack: number[] = [];
  const out: (Box & { area: number })[] = [];
  for (let start = 0; start < grey.length; start++) {
    if (seen[start] || grey[start]! < cut) continue;
    let [x0, y0, x1, y1, area] = [width, height, 0, 0, 0];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      area++;
      const visit = (j: number) => {
        if (!seen[j] && grey[j]! >= cut) {
          seen[j] = 1;
          stack.push(j);
        }
      };
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }
    if (y1 - y0 < maxHeight && x1 - x0 < maxHeight * 1.5) out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
  }
  return out;
}

function letter(image: Grey, box: Box, among: string): Letter {
  const grid = shape(image, box);
  const ratio = box.w / box.h;
  const best = new Map<string, number>();
  for (const t of TEMPLATES) {
    if (!among.includes(t.char)) continue;
    let sum = 0;
    for (let i = 0; i < grid.length; i++) sum += Math.abs(grid[i]! - t.grid[i]!);
    const off = sum / grid.length / 255 + 0.35 * Math.abs(Math.log(ratio / t.ratio));
    if (off < (best.get(t.char) ?? Infinity)) best.set(t.char, off);
  }
  const [first, second] = [...best].sort((a, b) => a[1] - b[1]);
  return { ...box, char: first![0], off: first![1], lead: second![1] - first![1] };
}

/** White, outlined text, one entry for each run of letters. A dot is only looked for beside other letters. */
export function readTexts(image: Grey, cut = 128, screen = image.width): { numbers: Text[]; words: Text[]; times: Text[] } {
  const min = Math.max(7, screen * 0.008);
  const found = patches(image, screen * 0.06, cut);
  const big = found.filter((p) => p.h >= min && p.w >= min * 0.3).sort((a, b) => a.x - b.x);
  const read = (among: string) => runs(big.map((p) => letter(image, p, among)), found);
  return { numbers: read(NUMBERS), words: read(LETTERS), times: read(TIMES) };
}

/** Black text on a light background, in one part of the picture. */
export function readDark({ width, height, data }: Rgba, box: Box, cut = 128) {
  const [x0, y0] = [Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y))];
  const [w, h] = [Math.min(width - x0, Math.round(box.w)), Math.min(height - y0, Math.round(box.h))];
  const grey = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * width + x0 + x) * 4;
      grey[y * w + x] = 255 - Math.max(data[p]!, data[p + 1]!, data[p + 2]!);
    }
  return readTexts({ width: w, height: h, grey }, cut, width).times;
}

/** Letters side by side, from left to right, joined up. */
function runs(all: Letter[], found: Box[]): Text[] {
  const letters = all.filter((l) => l.off < MAX_OFF);
  const unread = all.filter((l) => l.off >= MAX_OFF);
  const texts: (Text & { last: Letter })[] = [];
  for (const l of letters) {
    const middle = l.y + l.h / 2;
    const text = texts
      .filter((t) => l.x - (t.last.x + t.last.w) < Math.max(t.last.h, l.h) * 0.9 && l.x > t.last.x && Math.abs(t.last.y + t.last.h / 2 - middle) < l.h * 0.3 && l.h < t.last.h * 1.7 && l.h > t.last.h * 0.55)
      .sort((a, b) => b.x + b.w - (a.x + a.w))[0];
    if (!text) {
      texts.push({ x: l.x, y: l.y, w: l.w, h: l.h, text: l.char, letters: [l], torn: false, last: l });
      continue;
    }
    const gap = found.find((p) => p.h < l.h * 0.45 && p.w < l.h * 0.45 && p.x >= text.last.x + text.last.w - l.h * 0.35 && p.x + p.w <= l.x + 1 && Math.abs(p.y + p.h - (l.y + l.h)) < l.h * 0.2);
    // A wide space with nothing in it may hide a dot, and a lost dot makes a number ten times too big.
    if (!gap && /\d/.test(text.last.char) && /\d/.test(l.char) && l.x - (text.last.x + text.last.w) > l.h * 0.22) l.wide = true;
    text.text += (gap && /[v\d]/.test(text.last.char) && /\d/.test(l.char) ? "." : "") + l.char;
    text.last = l;
    const right = Math.max(text.x + text.w, l.x + l.w);
    const bottom = Math.max(text.y + text.h, l.y + l.h);
    text.y = Math.min(text.y, l.y);
    text.w = right - text.x;
    text.h = bottom - text.y;
    text.letters.push(l);
  }
  return texts.map(({ last: _, ...text }) => ({
    ...text,
    torn: unread.some((u) => u.h > text.h * 0.6 && u.h < text.h * 1.5 && Math.abs(u.y + u.h / 2 - text.y - text.h / 2) < text.h * 0.25 && u.x < text.x + text.w + text.h * 0.5 && u.x + u.w > text.x - text.h * 0.5),
  }));
}
