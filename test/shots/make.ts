/**
 * Draws stand-ins for four screens of the game, with plain shapes and the open font Baloo 2,
 * so the screenshot reader can be tested without anyone's screenshot or the game's art.
 *
 *   npx tsx test/shots/make.ts
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import chromium from "@sparticuz/chromium";
import { chromium as browserType } from "playwright-core";

const font = readFileSync(createRequire(import.meta.url).resolve("@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2")).toString("base64");
const at = (x: number, y: number, size: number, text: string, style = "") => `<b style="left:${x}px;top:${y}px;font-size:${size}px;${style}">${text}</b>`;
const box = (x: number, y: number, w: number, h: number, style: string) => `<i style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;${style}"></i>`;
const COLOR = { common: "#f1f1f1", rare: "#5dd8ff", epic: "#5dff8a", legendary: "#fcff5d" };
/** Never seen in a real picture, so these are guesses. */
const GUESSED = { ultimate: "#ff6b6b", mythic: "#d86bff" };
const dark = "color:#000;-webkit-text-stroke:0";
const pill = (x: number, y: number, text: string) => box(x, y, 78, 21, "background:#666;border:2px solid #000;border-radius:8px") + at(x + 8, y, 13, text);
const summon = (y: number, times: string, price: string) =>
  box(195, y, 130, 60, "background:#00a2ff;border:2px solid #000;border-radius:6px") + at(195, y - 13, 19, `Summon ${times}`) + box(170, y + 11, 15, 15, "background:#fa0;border-radius:4px") + at(205, y + 11, 19, price);

type Skill = [rarity: keyof typeof COLOR, level: number, copies: string];
const skillsTab = (tickets: string, header: string, skills: Skill[], times = "x5", price = "164") =>
  pill(55, 84, tickets) + at(195, 85, 21, `Skills ${header}`) + summon(620, times, price) +
  at(303, 628, 11, "Lv. 12", dark) + pill(303, 645, "3/60") +
  skills.map(([rarity, level, copies], n) => {
    const [x, y] = [49 + (n % 5) * 73, 170 + Math.floor(n / 5) * 84];
    return box(x, y, 48, 48, `background:${COLOR[rarity]};border:1.5px solid #000;border-radius:50%`) + box(x, y - 4, 16, 16, "background:#765;border:1.5px solid #000") + at(x, y + 22, 13, `Lv. ${level}`) + box(x, y + 40, 60, 14, "background:#2f0;border:2px solid #000;border-radius:8px") + at(x, y + 40, 11.5, copies);
  }).join("");
const pets = pill(55, 84, "21.6k") + at(195, 85, 21, "Pets") + pill(335, 84, "385") + summon(450, "x1", "100") +
  Object.values(COLOR).map((color, n) => box(50 + n * 73, 150, 46, 46, `background:${color};border:1.5px solid #000;border-radius:7px`) + at(50 + n * 73, 178, 13, `Lv. ${n + 1}`)).join("") +
  [1, 2, 3, 4].map((n) => box(20 + n * 79, 610, 58, 44, "background:#7cc;border:2px solid #000;border-radius:9px") + at(20 + n * 79, 646, 14, "Empty")).join("");
const main = (dim = "") =>
  `<div style="position:absolute;inset:0;${dim}">` + box(195, 220, 390, 440, "background:#000") + box(195, 640, 390, 400, "background:#f3f3f3") +
  at(87, 80, 10, "Somebody") + at(257, 87, 14, "2.05m") + at(353, 87, 14, "1385") + at(195, 315, 20, "Battle 4-7") +
  [98, 3, 57, 100].map((level, n) => box(50 + n * 72, 495, 60, 60, "background:#8465ff;border:1.5px solid #000;border-radius:6px") + at(50 + n * 72, 514, 13, `Lv. ${level}`)).join("") +
  box(195, 665, 94, 48, "background:#aaa;border:1.5px solid #888") + at(203, 677, 13, "7348") +
  box(286, 654, 75, 42, "background:#00a2ff;border:2px solid #000;border-radius:5px") + at(286, 643, 10, "Forge") + at(286, 657, 14, "Level 19") + at(286, 684, 10, "1d 9h", dark) +
  box(195, 715, 390, 44, "background:#c2c2c2") + at(230, 709, 10, "Hello all 12", "-webkit-text-stroke:0") + "</div>";
type Mount = [rarity: keyof typeof COLOR | keyof typeof GUESSED, level: number];
/** The list scrolls between the winders and the button, and its edges cut off whatever is past them. The first mount is the equipped one. */
const mounts = (list: Mount[], scrolled = 0) =>
  main("filter:brightness(.4)") + box(195, 440, 358, 520, "background:#fff;border:2px solid #000;border-radius:5px") + at(195, 203, 19, "Mounts") + pill(195, 233, "8.25k") +
  `<div style="position:absolute;left:0;top:246px;width:390px;height:315px;overflow:hidden">` +
  list.map(([rarity, level], n) => {
    const [x, y] = [62 + (n % 5) * 66.5, 36.5 + Math.floor(n / 5) * 66.5 - scrolled];
    const tile = box(x, y, 46, 46, `background:${{ ...COLOR, ...GUESSED }[rarity]};border:2px solid #000;border-radius:6px;${n ? "" : "opacity:.4"}`);
    // A drawing as dark as some of the game's, right up to the edge.
    const art = n % 3 === 2 ? box(x - 3, y + 6, 36, 30, "background:#333;border:1.5px solid #000") : box(x, y, 34, 14, "background:#a54;border:1.5px solid #000;border-radius:50%");
    return tile + (n ? art : box(x, y, 50, 15, "background:#444;border:2px solid #000;border-radius:8px") + at(x, y, 9, "Equipped")) + at(x, y + 27, 13, `Lv. ${level}`);
  }).join("") + "</div>" + summon(605, "x1", "44");
const many = (count: number): Mount[] => Array.from({ length: count }, (_, n) => [n < 6 ? "epic" : n < 14 ? "rare" : "common", n ? 1 : 37]);

const SCREENS = {
  skills: skillsTab("72.4k", "11/18", [["common", 34, "106/8"], ["common", 30, "58/8"], ["common", 27, "90/7"], ["rare", 16, "35/5"], ["rare", 24, "72/6"], ["rare", 9, "14/3"], ["epic", 4, "20/2"], ["epic", 7, "13/3"], ["epic", 5, "60/2"], ["legendary", 1, "2/2"], ["legendary", 2, "0/2"]]),
  "skills-cut": skillsTab("950", "4/18", [["common", 11, "41/4"], ["common", 6, "28/7"], ["common", 3, "9/2"], ["rare", 1, "7/2"]], "x15", "546"),
  pets,
  main: main(),
  mounts: mounts([["common", 37], ...Array<Mount>(8).fill(["common", 1])]),
  "mounts-colors": mounts([["legendary", 52], ["mythic", 1], ["ultimate", 4], ["ultimate", 1], ["legendary", 1], ["epic", 1], ["epic", 12], ["epic", 1], ["rare", 1], ["rare", 1], ["common", 1], ["common", 1]]),
  "mounts-long": mounts(many(32)),
  "mounts-full": mounts(many(20)),
  "mounts-scrolled": mounts(many(23), 90),
};

const browser = await browserType.launch({ executablePath: await chromium.executablePath(), args: chromium.args.filter((a) => a !== "--single-process"), headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
for (const [name, html] of Object.entries(SCREENS)) {
  await page.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
    body{margin:0;background:#fff} b,i{position:absolute;box-sizing:border-box}
    b{font:800 16px/1 B;color:#fff;-webkit-text-stroke:.2em #000;paint-order:stroke fill;transform:translate(-50%,-50%);white-space:nowrap}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL(`${name}.png`, import.meta.url).pathname });
}
await browser.close();
