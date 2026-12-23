/**
 * Draws the letters the screenshot reader looks for, from the open font Baloo 2 (SIL Open Font License),
 * and saves them as small grey pictures in shared/shot/glyphs.ts. Nothing here comes from the game.
 *
 *   npx tsx test/shots/glyphs.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import chromium from "@sparticuz/chromium";
import { chromium as browserType } from "playwright-core";
import { GRID_H, GRID_W, LETTERS, NUMBERS, shape, TIMES } from "../../shared/shot/shape.js";

const font = readFileSync(createRequire(import.meta.url).resolve("@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2")).toString("base64");
const CHARS = [...new Set(NUMBERS + LETTERS + TIMES)].join("");
const SIZE = 160;
const GROWS = (process.env.GROW ?? "-0.012,0.0001,0.012").split(",").map(Number);

const browser = await browserType.launch({ executablePath: await chromium.executablePath(), args: chromium.args.filter((a) => a !== "--single-process"), headless: true });
const page = await browser.newPage();
await page.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}</style><span style="font:800 20px B">0</span>`);
const drawn = await page.evaluate(async ({ chars, size, grows }) => {
  await document.fonts.load("800 20px B");
  const out: { char: string; width: number; height: number; grey: number[] }[] = [];
  // The game outlines its text, which thins or thickens the white part. Two weights cover both.
  for (const grow of grows) {
    for (const char of chars) {
      const canvas = Object.assign(document.createElement("canvas"), { width: size * 2, height: size * 2 });
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#000";
      c.fillRect(0, 0, size * 2, size * 2);
      c.font = `800 ${size}px B`;
      c.lineJoin = "round";
      c.lineWidth = Math.abs(grow) * size * 2;
      c.fillStyle = "#fff";
      c.fillText(char, size / 2, size * 1.4);
      c.strokeStyle = grow > 0 ? "#fff" : "#000";
      c.strokeText(char, size / 2, size * 1.4);
      const { data } = c.getImageData(0, 0, size * 2, size * 2);
      out.push({ char, width: size * 2, height: size * 2, grey: Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]!) });
    }
  }
  return out;
}, { chars: CHARS, size: SIZE, grows: GROWS });
await browser.close();

const glyphs = drawn.map(({ char, width, height, grey }) => {
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  grey.forEach((v, i) => {
    if (v < 128) return;
    const [x, y] = [i % width, Math.floor(i / width)];
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  });
  const box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  return { char, ratio: Number((box.w / box.h).toFixed(3)), grid: shape({ width, height, grey: Uint8Array.from(grey) }, box) };
});
const line = (g: (typeof glyphs)[number]) => `  [${JSON.stringify(g.char)}, ${g.ratio}, "${Buffer.from(g.grid).toString("base64")}"],`;
writeFileSync(
  new URL("../../shared/shot/glyphs.ts", import.meta.url),
  `// Made by test/shots/glyphs.ts from the font Baloo 2, (c) The Baloo 2 Project Authors, SIL Open Font License 1.1.
/** Letter, width over height, and a ${GRID_W} by ${GRID_H} grey picture of it. */
export const GLYPHS: readonly (readonly [char: string, ratio: number, grid: string])[] = [\n${glyphs.map(line).join("\n")}\n];\n`,
);
console.log(`${glyphs.length} letters`);
