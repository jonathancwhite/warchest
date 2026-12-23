/**
 * Checks a site that is online, with throwaway accounts it deletes again.
 *
 *   APP=https://... npx tsx test/browser/live.ts
 */
import { fileURLToPath } from "node:url";
import chromium from "@sparticuz/chromium";
import { chromium as browserType } from "playwright-core";
import type { ClanDetail, Invite, MemberResources, Plan } from "../../shared/api.js";
import { dayWindow, warDayNumber, warStart } from "../../shared/war/calendar.js";

const APP = process.env.APP!.replace(/\/$/, "");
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
  check(sent.length === 0, "and nothing is sent while they are");
  await browser.close();
} catch (error) {
  problems.push(String(error));
} finally {
  if (clan) check((await call(boss, "DELETE", clan)).status === 200, "the test clan is deleted");
  for (const who of cookies.keys()) if (who !== "nobody") check((await call(who, "POST", "/auth/delete-user", { password })).status === 200, `the ${who} test account is deleted`);
}
console.log(problems.length ? `\n${problems.length} problems:\n${problems.join("\n")}` : "\nAll good");
process.exit(problems.length ? 1 : 0);
