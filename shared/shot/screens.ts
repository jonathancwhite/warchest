import { COSTS, MAX_FORGE_LEVEL, MAX_HATCH_SLOTS } from "../war/data.js";
import { amountIn, center, readPrice, sure, type Read, type Rounded, type Seen } from "./shared.js";
import { countMounts, type MountCount } from "./mounts.js";
import { readDark, type Rgba, type Text } from "./text.js";

const isTitle = (word: RegExp, { width }: Rgba) => (t: Text) => word.test(t.text) && Math.abs(center(t) - width / 2) < width * 0.1;

export type PetsShot = { eggshells: Rounded | null; gems: Rounded | null; /** Only known when all four are empty. */ emptySlots: number | null };
/** The Pets tab. Its list of pets is too long for pictures, so they're counted from the Upgrade window (petCounts.ts). */
export function readPets(picture: Rgba, { numbers, words }: Seen): PetsShot | null {
  const { width, height } = picture;
  const title = words.find((w) => w.y < height * 0.25 && isTitle(/^Pets$/, picture)(w));
  if (!title) return null;
  const beside = (t: Text) => Math.abs(t.y + t.h / 2 - title.y - title.h / 2) < title.h * 0.8;
  return {
    eggshells: amountIn(numbers, (t) => beside(t) && t.x + t.w < width * 0.36),
    gems: amountIn(numbers, (t) => beside(t) && t.x > width * 0.7),
    emptySlots: words.filter((w) => w.text === "Empty").length === MAX_HATCH_SLOTS ? MAX_HATCH_SLOTS : null,
  };
}

export type MountsShot = { winders: Rounded | null; windersPerMount: Read | null; /** Null when no mounts could be made out. */ mounts: MountCount | null };
/** The Mounts window. The main screen shows dimly behind it, so only what is under its own title counts. */
export function readMounts(picture: Rgba, { numbers, words }: Seen): MountsShot | null {
  const title = words.find((w) => w.y < picture.height * 0.4 && isTitle(/^Mou?n?ts$/, picture)(w));
  if (!title) return null;
  const winders = (t: Text) => t.y > title.y + title.h && t.y < title.y + title.h * 3 && Math.abs(center(t) - picture.width / 2) < picture.width * 0.15;
  return {
    winders: amountIn(numbers, winders),
    windersPerMount: readPrice(numbers, 1, COSTS.windersPerMount / 2, COSTS.windersPerMount),
    mounts: countMounts(picture, numbers, title, numbers.find((t) => winders(t) && /\d[kmb]?$/.test(t.text))),
  };
}

export type MainShot = { coins: Rounded | null; gems: Rounded | null; hammers: Rounded | null; forgeLevel: Read | null; forgeHoursLeft: Read | null };
/** The main screen, found by "Level 24" on the forge button. Names and the chat are never looked at. */
export function readMain(picture: Rgba, { numbers, words }: Seen, cut?: number): MainShot | null {
  const { width, height } = picture;
  const forge = words.find((w) => /^Level/.test(w.text) && w.y > height * 0.5 && w.x > width * 0.5);
  if (!forge) return null;
  // "Level" can run into the number, so only what stands to its right counts.
  const digits = numbers
    .filter((t) => Math.abs(t.y + t.h - forge.y - forge.h) < forge.h * 0.4)
    .flatMap((t) => t.letters)
    .filter((l) => l.x > forge.x + forge.w && l.x < forge.x + forge.w + forge.h * 3 && /\d/.test(l.char));
  const value = Number(digits.map((l) => l.char).join(""));
  const top = numbers.filter((t) => t.y < height * 0.16 && t.x > width * 0.5 && /\d[kmb]?$/.test(t.text));
  const row = top.filter((t) => Math.abs(t.y - (top[0]?.y ?? 0)) < t.h).sort((a, b) => a.x - b.x);
  const below = readDark(picture, { x: forge.x - forge.h, y: forge.y + forge.h * 1.4, w: forge.h * 7, h: forge.h * 2.4 }, cut).sort((a, b) => a.x - b.x);
  return {
    coins: row.length === 2 ? amountIn(numbers, (t) => t === row[0]) : null,
    gems: row.length === 2 ? amountIn(numbers, (t) => t === row[1]) : null,
    hammers: amountIn(numbers, (t) => t.x > width * 0.35 && t.x + t.w < forge.x && t.y > forge.y && t.y < forge.y + forge.h * 4),
    forgeLevel: value >= 1 && value <= MAX_FORGE_LEVEL ? { value, sure: sure({ letters: digits, torn: false }) } : null,
    forgeHoursLeft: hours(below),
  };
}

/** "3d 22h" in hours. */
function hours(texts: Text[]): Read | null {
  const text = texts.map((t) => t.text).join("");
  const match = text.match(/^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!text || !match) return null;
  const [d, h, m] = match.slice(1).map((n) => Number(n ?? 0)) as [number, number, number];
  return { value: Math.round((d * 24 + h + m / 60) * 10) / 10, sure: texts.every(sure) };
}
