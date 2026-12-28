/**
 * Checks a site that is online, with throwaway accounts it deletes again.
 *
 *   APP=https://... npx tsx test/browser/live.ts
 *
 * With a clan's key as well, it ties the test clan to it. This log is public, so it prints counts and never names.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import chromium from "@sparticuz/chromium";
import { chromium as browserType } from "playwright-core";
import { GUIDE_KEYS, PICTURES, type BattleView, type ClanDetail, type GameClanView, type Invite, type Me, type MemberResources, type Plan } from "../../shared/api.js";
import { dayWindow, warDayNumber, warStart } from "../../shared/war/calendar.js";
import { petPicture } from "./pet-picture.js";

const APP = process.env.APP!.replace(/\/$/, "");
/** Read from the event, not from a variable, because the workflow prints its variables. */
const clanKey = process.env.GITHUB_EVENT_PATH ? (JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).inputs?.clan as string | undefined) : process.env.CLAN;
const rivalKey = process.env.GITHUB_EVENT_PATH ? (JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).inputs?.rival as string | undefined) : process.env.RIVAL;
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const password = crypto.randomUUID();
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) problems.push(what);
};
const cookies = new Map<string, string>();
async function call<T = unknown>(who: string, method: string, path: string, json?: unknown) {
  const response = await fetch(`${APP}/api${path}`, {
    method,
    headers: { cookie: cookies.get(who) ?? "", origin: APP, ...(json !== undefined && { "content-type": "application/json" }) },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const cookie = response.headers.get("set-cookie");
  if (cookie && !cookies.has(who)) cookies.set(who, cookie.split(";")[0]!);
  return { status: response.status, body: (await response.json().catch(() => null)) as T };
}
// Sign-ups are limited to a few every ten seconds.
const pause = () => new Promise((resolve) => setTimeout(resolve, 12_000));

/** Asks until it is so, or time is up. */
async function until<T>(ask: () => Promise<T>, done: (value: T) => boolean, seconds: number): Promise<T> {
  const end = Date.now() + seconds * 1_000;
  for (;;) {
    const value = await ask();
    if (done(value) || Date.now() > end) return value;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}

let clan = "";
let boss = "owner";
try {
  check((await call("nobody", "GET", "/health")).status === 200, "the site answers");
  for (const who of ["owner", "leader", "member", "outsider"]) {
    const signUp = () => call(who, "POST", "/auth/sign-up/email", { name: `Test ${who}`, email: `live-check-${who}-${run}@example.com`, password });
    let { status } = await signUp();
    if (status === 429) {
      await pause();
      ({ status } = await signUp());
    }
    check(status === 200, `${who} can sign up`);
  }
  clan = `/clans/${(await call<{ id: string }>("owner", "POST", "/clans", { name: "Live check", playerName: "Test owner" })).body.id}`;
  const { code } = (await call<Invite>("owner", "POST", `${clan}/invites`, {})).body;
  for (const who of ["leader", "member"]) check((await call(who, "POST", `/invites/${code}/join`, { playerName: `Test ${who}` })).status === 200, `${who} joins with the invite`);
  const { members } = (await call<ClanDetail>("owner", "GET", clan)).body;
  const id = (name: string) => members.find((m) => m.name === `Test ${name}`)!.id;
  check((await call("owner", "PATCH", `${clan}/members/${id("leader")}`, { role: "leader" })).status === 200, "the owner appoints a leader");
  check((await call("member", "PUT", `${clan}/resources/me`, { winders: 5_000, mounts: { rare: 12 }, tickets: 2_000, ownedSkills: { meat: { level: 29, copies: 43 } }, eggshells: 9_000, vials: null, notes: "Test" })).status === 200, "a member saves resources");
  const seen = (await call<MemberResources[]>("leader", "GET", `${clan}/resources`)).body.find((r) => r.memberId === id("member"));
  check(seen?.data.winders === 5_000 && seen.data.mounts.rare === 12 && seen.data.ownedSkills.meat.level === 29, "the leader sees them, skills included");
  check((await call("member", "GET", `${clan}/resources`)).status === 403, "a plain member doesn't see everyone's");
  check((await call("outsider", "GET", clan)).status === 404, "someone outside the clan sees nothing");

  const now = new Date();
  const start = warStart(now);
  const day = [1, 2, 3, 4, 5].find((d) => d >= warDayNumber(now));
  if (day) {
    const spendAt = new Date(+dayWindow(start, day as 1).endsAt - 60_000).toISOString();
    check((await call("leader", "PUT", `${clan}/wars/${start}/plans/${day}`, { spendAt, memberIds: [id("member")] })).status === 200, `the leader calls a Day ${day} snipe`);
    check((await call<Plan[]>("member", "GET", `${clan}/wars/${start}/plans`)).body[0]?.callUps.length === 1, "the member sees their orders");
  }

  const maya = `${clan}/members/${id("member")}`;
  check((await call("leader", "POST", `${maya}/owner`)).status === 403, "a leader can't transfer the clan");
  check((await call("owner", "POST", `${clan}/members/${id("leader")}/owner`)).status === 200, "the owner transfers the clan");
  boss = "leader";
  check((await call<ClanDetail>("owner", "GET", clan)).body.role === "leader", "and stays on as a leader");
  check((await call("owner", "DELETE", `${clan}/members/${id("leader")}`)).status === 403, "no one can remove the owner");
  check((await call("owner", "DELETE", maya)).status === 200, "a leader removes a member");
  check((await call("member", "GET", clan)).status === 404, "who loses access right away");

  const browser = await browserType.launch({ executablePath: await chromium.executablePath(), args: chromium.args.filter((a) => a !== "--single-process"), headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const [name, ...value] = cookies.get("leader")!.split("=");
  await context.addCookies([{ name: name!, value: value.join("="), url: APP }]);
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  await page.goto(`${APP}/c${clan.replace("/clans", "")}`);
  const guide = page.locator("[data-slot=guide]");
  await guide.waitFor({ timeout: 20_000 });
  check(await guide.getByText("This is your war at a glance").isVisible(), "a leader's first visit to War starts the war steps");
  let steps = 1;
  while (await guide.getByRole("button", { name: "Next" }).count()) {
    await guide.getByRole("button", { name: "Next" }).click();
    steps++;
  }
  const saved = page.waitForResponse((r) => r.url().endsWith("/me/guides/war-leader"));
  await guide.getByRole("button", { name: "Done" }).click();
  check((await saved).ok() && (await call<Me>("leader", "GET", "/me")).body.guides.includes("war-leader"), `all ${steps} steps play, and the account remembers`);
  await page.reload();
  await page.getByRole("button", { name: "Show this page's guide" }).click();
  await guide.getByRole("button", { name: "Skip" }).click();
  check(true, "and they play again when asked");
  for (const key of GUIDE_KEYS) await call("leader", "PUT", `/me/guides/${key}`);
  for (const [path, heading] of [["", /war/i], ["/snipe", /snipe planning/i], ["/members", /members/i], ["/resources", /my resources/i], ["/clan", /live check/i]] as const) {
    await page.goto(`${APP}/c${clan.replace("/clans", "")}${path}`);
    await page.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: 15_000 });
    check(true, `the ${path.slice(1) || "war"} page opens on a phone`);
  }
  await page.goto(`${APP}/c${clan.replace("/clans", "")}/resources`);
  await page.getByRole("button", { name: "Fill in from screenshots" }).click();
  const sent: string[] = [];
  page.on("request", (request) => request.method() !== "GET" && sent.push(request.url()));
  await page.getByLabel("Screenshots", { exact: true }).setInputFiles(["main", "skills", "pets", "mounts"].map((n) => fileURLToPath(new URL(`../shots/${n}.png`, import.meta.url))));
  await page.getByRole("button", { name: "Add another picture" }).waitFor({ timeout: 60_000 });
  check((await page.getByLabel("Meat level in the picture").inputValue()) === "34" && (await page.getByRole("dialog").getByLabel("Hammers").inputValue()) === "7,348", "screenshots are read on a phone");
  check((await page.getByLabel("Common mounts in the picture").inputValue()) === "8", "and the mounts in them are counted");
  await page.getByLabel("Screenshots", { exact: true }).setInputFiles(petPicture([["common", 71], ["rare", 144], ["epic", null]]));
  await page.getByText("215 to merge.").waitFor({ timeout: 60_000 });
  const petsIn = (tier: string) => page.getByLabel(`${tier} pets in the picture`).inputValue();
  check((await petsIn("Common")) === "71" && (await petsIn("Rare")) === "144" && (await petsIn("Epic")) === "", "pets are read from a pet's Upgrade window, and a tier without a number stays empty");
  const spill = await page.getByRole("dialog").evaluate((d) => Math.max(d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth));
  check(spill <= 0, "what was read fits a phone");
  mkdirSync("live-shots", { recursive: true });
  await page.getByText("215 to merge.").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "live-shots/pets-read-phone.png" });
  check(sent.length === 0, "and nothing is sent while they are");
  for (const skill of ["morale", "bomb"]) await page.getByLabel("Which skill, now Unnamed skill").first().selectOption(skill);
  await page.getByRole("button", { name: "Fill in the form" }).click();
  await page.getByRole("button", { name: "Save" }).last().click();
  await page.getByText("Saved. Your leaders can see it now.").waitFor();
  const { pets } = (await call<MemberResources>("leader", "GET", `${clan}/resources/me`)).body.data;
  check(pets.common === 71 && pets.rare === 144 && pets.epic === null, "and saved once the member says so");

  const names = await until(async () => (await call<string[]>("nobody", "GET", "/pictures")).body, (list) => list.length >= PICTURES.length, 120);
  check(names.length === PICTURES.length, `${names.length} of ${PICTURES.length} pictures are saved`);
  mkdirSync("live-shots", { recursive: true });
  const r = (await call<MemberResources>("leader", "GET", `${clan}/resources/me`)).body.data;
  const owned = Object.fromEntries(Object.keys(r.ownedSkills).slice(0, 12).map((key, i) => [key, { level: 30 - i * 2, copies: 11 + i * 7 }]));
  await call("leader", "PUT", `${clan}/resources/me`, { ...r, ownedSkills: owned, eggs: { common: 12, rare: 9, epic: 31, legendary: 14, ultimate: 3, mythic: 1, heroic: 1, infinite: 1, eternal: 1 }, slots: [{ rarity: "epic", hoursLeft: 2 }, { rarity: "mythic", hoursLeft: 20 }], eggshells: 21_600 });
  const wide = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark" });
  await wide.addCookies([{ name: name!, value: value.join("="), url: APP }]);
  for (const [size, p] of [["phone", page], ["desktop", await wide.newPage()]] as const) {
    await p.goto(`${APP}/c${clan.replace("/clans", "")}/resources`);
    await p.getByLabel("Meat level").waitFor();
    await p.waitForLoadState("networkidle");
    const broken = await p.locator("img").evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth === 0).length);
    const shown = await p.locator('img[src^="/api/pictures/"]').count();
    check(broken === 0 && shown > 25, `${shown} pictures show on My resources (${size}), ${broken} broken`);
    await p.screenshot({ path: `live-shots/resources-${size}.png`, fullPage: true });
    await p.goto(`${APP}/c${clan.replace("/clans", "")}/members`);
    await p.getByText("Test leader").filter({ visible: true }).first().click();
    await p.getByRole("dialog").getByText("Unhatched eggs").waitFor();
    await p.waitForLoadState("networkidle");
    await p.screenshot({ path: `live-shots/member-${size}.png` });
  }
  await browser.close();

  if (clanKey) {
    const view = async () => (await call<GameClanView>("leader", "GET", `${clan}/game`)).body;
    check((await call("leader", "PUT", `${clan}/game`, { id: clanKey })).status === 200, "the clan is tied to its page on forgemaster.pro");
    const roster = await until(view, (v) => v.clan !== null || v.missing || v.stuck, 60);
    const hours = (iso: string | null | undefined) => (iso ? ((Date.now() - Date.parse(iso)) / 3_600_000).toFixed(1) : "?");
    check(roster.players.length > 0, `its roster comes in: ${roster.players.length} players, ${hours(roster.clan?.asOf)} hours old there`);
    const add = roster.players.slice(0, 48).map((p) => p.id);
    const began = Date.now();
    check((await call("leader", "POST", `${clan}/game/match`, { add })).status === 200, `${add.length} of them are added`);
    const full = await until(view, (v) => v.buildsLeft === 0 || v.stuck, 180);
    const builds = full.players.flatMap((p) => p.build ?? []);
    check(builds.length + full.players.filter((p) => p.hidden).length === add.length, `${builds.length} builds come in after ${Math.round((Date.now() - began) / 1_000)} seconds, ${full.players.filter((p) => p.hidden).length} hidden`);
    const ages = builds.map((b) => Number(hours(b.asOf))).sort((a, b) => a - b);
    console.log(`     builds are ${ages[0]} to ${ages.at(-1)} hours old there`);
    console.log(`     with a forge level: ${builds.filter((b) => b.forgeLevel).length}, with skills: ${builds.filter((b) => b.skills.length).length}, with power: ${full.players.filter((p) => p.power !== null).length}, with a rank: ${full.players.filter((p) => p.role).length}`);
    const unknown = [...new Set(builds.flatMap((b) => b.skills.filter((s) => s.key === null).map((s) => s.name)))];
    check(unknown.length === 0, `every skill is known${unknown.length ? `, except ${unknown.join(", ")}` : ""}`);

    if (rivalKey) {
      const path = `${clan}/wars/${warStart(new Date())}/battle`;
      check((await call("leader", "PUT", path, { id: rivalKey })).status === 200, "a clan to face is linked");
      const began = Date.now();
      const { ours, theirs, odds } = await until(async () => (await call<BattleView>("leader", "GET", path)).body, (v) => v.odds !== null || v.missing !== null || v.stuck, 90);
      check(odds !== null, `the brawl is predicted after ${Math.round((Date.now() - began) / 1_000)} seconds`);
      const side = (s: typeof ours) => s && `${s.members} members, ${s.unseen} without a build, war tech ${s.war ? `${s.war.damage}/${s.war.health}` : "unknown"}, builds ${hours(s.asOf)} and tech ${hours(s.techAsOf)} hours old`;
      console.log(`     ours: ${side(ours)}\n     theirs: ${side(theirs)}\n     win ${odds?.win}, lose ${odds?.lose}, left ${odds?.left.map((n) => n.toFixed(1)).join(" and ")}`);
    }
  }
} catch (error) {
  problems.push(String(error));
} finally {
  if (clan) check((await call(boss, "DELETE", clan)).status === 200, "the test clan is deleted");
  for (const who of cookies.keys()) if (who !== "nobody") check((await call(who, "POST", "/auth/delete-user", { password })).status === 200, `the ${who} test account is deleted`);
}
console.log(problems.length ? `\n${problems.length} problems:\n${problems.join("\n")}` : "\nAll good");
process.exit(problems.length ? 1 : 0);
