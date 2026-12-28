/**
 * Walks through the real site in a browser: sign up, start a clan, invite,
 * join, save resources, appoint a leader, plan and call a snipe. Takes pictures.
 *
 *   APP=http://localhost:8991 OUT=/tmp/shots npx tsx test/browser/walk.ts
 */
import { mkdirSync } from "node:fs";
import chromium from "@sparticuz/chromium";
import { chromium as browserType, type Page } from "playwright-core";
import { GUIDE_KEYS } from "../../shared/api.js";
import { addSampleClan, SAMPLE_PEOPLE } from "../../shared/sample.js";
import { petPicture } from "./pet-picture.js";

const APP = process.env.APP ?? "http://localhost:8991";
const OUT = process.env.OUT ?? "/tmp/shots";
mkdirSync(OUT, { recursive: true });
const run = Date.now().toString(36);
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) problems.push(what);
};

const browser = await browserType.launch({
  executablePath: await chromium.executablePath(),
  args: chromium.args.filter((a) => a !== "--single-process"),
  headless: true,
});
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "America/Chicago" };
const DESKTOP = { viewport: { width: 1360, height: 860 }, timezoneId: "America/Chicago" };

async function open(options: object) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/status of 40\d/.test(m.text()) && problems.push(`console: ${m.text()}`));
  return page;
}
const settle = (page: Page) => page.waitForLoadState("networkidle").then(() => page.waitForTimeout(350));
async function shot(page: Page, name: string, fullPage = false) {
  await settle(page);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(wide <= 0, `${name} fits the screen${wide > 0 ? ` (${wide}px too wide)` : ""}`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}
async function signUp(page: Page, name: string) {
  await page.getByLabel("Your name in the game").fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}-${run}@example.com`);
  await page.getByLabel("Password").fill("a long enough password");
  await page.getByRole("button", { name: "Create account" }).click();
}

const guide = (page: Page) => page.locator("[data-slot=guide]");
/** Skips the guides, so the rest can be tried. They have their own part further down. */
async function skipGuides(page: Page) {
  for (const key of GUIDE_KEYS) await page.request.put(`${APP}/api/me/guides/${key}`, { headers: { origin: APP } });
}
/** Goes through the guide on screen. Checks each step fits, and that its card leaves what it points at in the open. */
async function playGuide(page: Page, name: string, pictures: number[] = []) {
  await guide(page).waitFor({ timeout: 10_000 });
  const titles: string[] = [];
  const bad: string[] = [];
  for (;;) {
    await page.waitForTimeout(420);
    const title = await guide(page).getByRole("heading").innerText();
    titles.push(title);
    const at = await page.evaluate(() => {
      const card = document.querySelector("[data-slot=guide]")!.getBoundingClientRect();
      const light = document.querySelector("[data-guide-light]")!.getBoundingClientRect();
      const across = Math.min(card.right, light.right) - Math.max(card.left, light.left);
      const down = Math.min(card.bottom, light.bottom) - Math.max(card.top, light.top);
      return { inside: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight, lit: light.width > 10 && light.height > 10 && light.top >= 0 && light.top < innerHeight, covers: light.width > 10 && across > 2 && down > 2 };
    });
    if (!at.inside) bad.push(`"${title}" runs off the screen`);
    if (at.covers) bad.push(`"${title}" covers what it points at`);
    if (pictures.includes(titles.length)) await page.screenshot({ path: `${OUT}/guide-${name}-${titles.length}.png` });
    const done = guide(page).getByRole("button", { name: "Done" });
    if (await done.count()) {
      await done.click();
      break;
    }
    await guide(page).getByRole("button", { name: "Next" }).click();
  }
  await guide(page).waitFor({ state: "detached" });
  check(bad.length === 0, `the ${name} guide fits, in ${titles.length} steps${bad.length ? `: ${bad.join(", ")}` : ""}`);
  return titles;
}

/** The six war days, down to the smallest phones: the same width, evenly apart, no word cut off. */
async function checkDays(page: Page, name: string) {
  const size = page.viewportSize()!;
  const states = new Set<string>();
  const bad: string[] = [];
  for (const width of [320, 360, 390, 430, 768, 1360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(150);
    const days = await page.locator("[data-day]").evaluateAll((all) =>
      all.map((li) => {
        const [block, word] = [li.firstElementChild!, li.firstElementChild!.lastElementChild!];
        const [b, li_] = [block.getBoundingClientRect(), li.getBoundingClientRect()];
        const range = document.createRange();
        range.selectNodeContents(word);
        const w = range.getBoundingClientRect();
        return { state: (li as HTMLElement).dataset.day!, left: li_.left, width: b.width, fits: w.left >= b.left + 1 && w.right <= b.right - 1 && w.bottom <= b.bottom };
      }),
    );
    const near = (list: number[]) => Math.max(...list) - Math.min(...list) < 1;
    if (days.length !== 6 || !near(days.map((d) => d.width)) || !near(days.slice(1).map((d, i) => d.left - days[i]!.left))) bad.push(`uneven at ${width}`);
    for (const d of days) {
      states.add(d.state);
      if (!d.fits) bad.push(`${d.state} is cut at ${width}`);
    }
    if (width === 320) await page.locator("ol:has([data-day])").screenshot({ path: `${OUT}/days-${name.replace(/\W+/g, "-")}-320.png` });
  }
  await page.setViewportSize(size);
  check(bad.length === 0, `the war days are even and readable on ${name} (${[...states].join(", ")})${bad.length ? `: ${bad.join(", ")}` : ""}`);
}

/* The first run, by hand */
const owner = await open(DESKTOP);
await owner.goto(APP);
await shot(owner, "landing-desktop");
await checkDays(owner, "the front page");
await owner.getByRole("link", { name: "Start your clan" }).click();
await shot(owner, "sign-up-desktop");
await signUp(owner, "Brannock");
await owner.getByLabel("Clan name").fill("First Light");
await shot(owner, "start-clan-desktop");
await owner.getByRole("button", { name: "Start clan" }).click();
await owner.getByLabel("Which game server is First Light on?").waitFor();
await shot(owner, "ask-server-desktop");
const firstSteps = await playGuide(owner, "war-new-clan-desktop", [1, 2, 3]);
check(firstSteps.includes("Plan a snipe") && firstSteps.at(-1) === "See this again any time", "a clan's first leader gets the war steps, and learns how to see them again");
await owner.getByRole("heading", { name: "This week's war" }).waitFor();
check(true, "a new account can start a clan");
await owner.reload();
await settle(owner);
await owner.waitForTimeout(1_000);
check((await guide(owner).count()) === 0, "and they don't come back by themselves");
await owner.getByRole("button", { name: "Show this page's guide" }).click();
check((await playGuide(owner, "war-replay-desktop")).length === firstSteps.length - 1, "until they press Guide");
await skipGuides(owner);
await owner.reload();
await owner.getByRole("heading", { name: "This week's war" }).waitFor();
await checkDays(owner, "a new clan's War page");
await owner.getByRole("link", { name: "Members" }).first().click();
await owner.getByRole("button", { name: "Invite members" }).click();
await owner.getByRole("button", { name: /invite link/ }).click();
const link = await owner.getByLabel("Invite link").inputValue();
check(link.startsWith(`${APP}/join/`), "an invite link is made");

const member = await open(PHONE);
await member.goto(link);
await shot(member, "invite-phone");
await member.getByRole("link", { name: "Create an account to join" }).click();
await signUp(member, "Tamsin");
await member.getByRole("button", { name: "Join clan" }).click();
await playGuide(member, "resources-phone", [1, 3, 4]);
await member.getByRole("heading", { name: "My resources" }).waitFor();
check(true, "the invite brings a new person straight into the clan");
await member.getByLabel("Eggshells available").fill("3,200");
await member.getByLabel("Count in rows of 5").check();
await member.getByLabel("Mythic unhatched egg rows").fill("6.2");
await member.getByRole("button", { name: "Fill in from screenshots" }).click();
await shot(member, "screenshots-phone");
const pictures = ["main", "skills-cut", "mounts", "pets"].map((n) => new URL(`../shots/${n}.png`, import.meta.url).pathname);
await member.getByLabel("Screenshots", { exact: true }).setInputFiles(pictures);
await member.getByRole("heading", { name: "Look these over" }).waitFor();
await member.getByRole("button", { name: "Add another picture" }).waitFor({ timeout: 60_000 });
await shot(member, "screenshots-read-phone");
check((await member.getByLabel("Hammers", { exact: true }).last().inputValue()) === "7,348", "a screenshot's numbers show for checking first");
check((await member.getByLabel("Common mounts in the picture").inputValue()) === "8" && (await member.getByText("9 in the picture: 1 equipped and 8 to merge.").isVisible()), "mounts are counted without the equipped one");
check(await member.getByRole("button", { name: "Fill in the form" }).isDisabled(), "a skill the picture can't name has to be picked");
await member.getByLabel("Screenshots", { exact: true }).setInputFiles(petPicture([["common", 71], ["rare", 144], ["epic", null]]));
await member.getByText("215 to merge.").waitFor({ timeout: 60_000 });
await shot(member, "screenshots-pets-phone");
check((await member.getByLabel("Rare pets in the picture").inputValue()) === "144" && (await member.getByLabel("Epic pets in the picture").inputValue()) === "" && (await member.getByText("no clear number for Epic").isVisible()), "pets are read from the Upgrade window, and a tier without a number stays empty");
await member.getByLabel("Which skill, now Unnamed skill").selectOption("berserk");
await member.getByRole("button", { name: "Fill in the form" }).click();
check((await member.getByLabel("Rare hatched pets").inputValue()) === "144" && (await member.getByLabel("Epic hatched pets").inputValue()) === "", "the pets are filled in");
check((await member.getByLabel("Berserk copies").inputValue()) === "7" && (await member.getByLabel("Clock Winders available").inputValue()) === "8,250" && (await member.getByLabel("Common mounts", { exact: true }).inputValue()) === "8", "and then fill in the form");
await member.getByRole("button", { name: "Fill in from screenshots" }).click();
await member.getByLabel("Screenshots", { exact: true }).setInputFiles(new URL("../shots/mounts-long.png", import.meta.url).pathname);
await member.getByRole("button", { name: "Add another picture" }).waitFor({ timeout: 60_000 });
await shot(member, "screenshots-long-phone");
check((await member.getByLabel("Common mounts in the picture").inputValue()) === "", "a list that may go on isn't counted");
await member.getByRole("button", { name: "Fill in the form" }).click();
check((await member.getByLabel("Common mounts", { exact: true }).inputValue()) === "8", "and leaves the count that was there");
check((await member.getByLabel("Gems for war").inputValue()) === "", "gems are left for them to give");
await member.getByLabel("Clock Winders available").fill("12.5k");
await member.getByLabel("Meat level").fill("29");
await member.getByLabel("Meat copies").fill("43");
await member.getByLabel("Shuriken copies").fill("69");
await member.getByText("Add its level").waitFor();
await member.getByLabel("Shuriken level").fill("11");
check((await member.getByText("+5 to 34").count()) === 1 && (await member.getByText("+14 to 25").count()) === 1, "each skill shows how far its copies take it");
check((await member.getByText("34 upgrades ready").count()) === 1, "and the upgrades are added up");
await member.getByLabel("Epic hatched pets").fill("0");
await member.getByLabel("Rare hatched pets").fill("");
await member.getByLabel("Green vials for clan tech").fill("140");
await member.getByLabel("Notes").fill("Back on Friday");
await member.getByRole("button", { name: "Save" }).last().click();
await member.getByText("Saved. Your leaders can see it now.").waitFor();
await member.reload();
await settle(member);
check((await member.getByLabel("Clock Winders available").inputValue()) === "12,500", "numbers typed as 12.5k are saved as 12,500");
check((await member.getByLabel("Shuriken level").inputValue()) === "11", "skill levels are saved");
check((await member.getByLabel("Mythic unhatched egg rows").inputValue()) === "6.2", "egg rows come back as they were typed");
await member.getByLabel("Count in rows of 5").uncheck();
check((await member.getByLabel("Mythic unhatched eggs").inputValue()) === "31", "and are kept as single eggs");
check((await member.getByLabel("Epic hatched pets").inputValue()) === "0" && (await member.getByLabel("Rare hatched pets").inputValue()) === "", "0 and blank stay apart");
await member.getByRole("button", { name: "Nothing has changed" }).click();
await member.getByText("Saved. Your leaders can see it now.").first().waitFor();
check(true, "one tap says nothing has changed");
const clanUrl = member.url().replace("/resources", "");
await member.goto(clanUrl);
await guide(member).getByText("This is your clan's war").waitFor();
await guide(member).getByRole("button", { name: "Skip" }).click();
await member.getByText("Press Guide at the top of any page").waitFor();
await member.reload();
await settle(member);
await member.waitForTimeout(1_000);
check((await guide(member).count()) === 0, "a skipped guide stays away");
await member.goto(`${clanUrl}/snipe`);
await settle(member);
check(!member.url().endsWith("/snipe"), "a plain member can't open Snipe planning");
check((await member.getByRole("link", { name: "Snipe" }).count()) === 0, "and doesn't see it in the menu");

await owner.reload();
await settle(owner);
await owner.getByRole("button", { name: "Manage Tamsin" }).last().click();
await owner.getByRole("menuitem", { name: "Make a leader" }).click();
await owner.getByText("Tamsin is a leader now").waitFor();
await member.goto(clanUrl);
const promoted = await playGuide(member, "war-new-leader-phone", [1, 2, 4]);
check(promoted[0] === "This is your war at a glance" && promoted.at(-1) === "Plan a snipe", "someone made a leader later gets the leaders' war steps then");
await skipGuides(member);
await member.reload();
await settle(member);
check((await member.getByRole("link", { name: "Snipe" }).count()) > 0, "after the owner appoints them, Snipe planning opens");

/* Reporting for someone who isn't on the site */
await owner.getByRole("button", { name: "Add players" }).click();
await owner.getByLabel("Names in the game, one on each line").fill("Rook\nFinch\nRook");
await shot(owner, "add-players-desktop");
await owner.getByRole("button", { name: "Add 2 players" }).click();
await owner.getByRole("button", { name: "Manage Rook" }).last().click();
await owner.getByRole("menuitem", { name: "Fill in for them" }).click();
await owner.getByRole("heading", { name: "Rook's resources" }).waitFor();
await owner.getByLabel("Skill tickets available").fill("4,400");
await owner.getByRole("button", { name: "Save" }).first().click();
await owner.getByRole("heading", { name: "Members", level: 1 }).waitFor();
await owner.getByRole("button", { name: "Rook", exact: false }).filter({ visible: true }).first().click();
await owner.getByText("by Brannock").waitFor();
check(true, "a leader can report for a player who isn't on the site, and it says who did");

/* A full clan, for the pictures */
const cookies = new Map<string, string>();
for (const { user, name } of SAMPLE_PEOPLE) {
  if (!user) continue;
  const response = await fetch(`${APP}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: APP },
    body: JSON.stringify({ name, email: `${user}-${run}@sample.example`, password: "a long enough password" }),
  });
  cookies.set(user, response.headers.get("set-cookie")!.split(";")[0]);
}
const clanId = await addSampleClan(async (user, method, path, json) => {
  const response = await fetch(`${APP}/api${path}`, {
    method,
    headers: { cookie: cookies.get(user)!, origin: APP, ...(json !== undefined && { "content-type": "application/json" }) },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json();
}, new Date());

async function as(user: string, options: object) {
  const page = await open(options);
  const [name, ...value] = cookies.get(user)!.split("=");
  await page.context().addCookies([{ name, value: value.join("="), url: APP }]);
  return page;
}
/* Every page's guide, in a clan with people and numbers in it */
for (const [size, options] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  for (const user of ["owner", "member"]) {
    const page = await as(user, options);
    const pages = user === "owner" ? ["", "/resources", "/snipe", "/members", "/clan"] : ["", "/resources", "/members", "/clan"];
    for (const path of pages) {
      await page.goto(`${APP}/c/${clanId}${path}`);
      const name = `${path.slice(1) || "war"}-${user}-${size}`;
      if (size === "phone") {
        // Seen on the computer by now, so it only plays when asked.
        await settle(page);
        await page.getByRole("button", { name: "Show this page's guide" }).click();
      }
      await playGuide(page, name, [1, 2, 3, 4, 5, 6, 7]);
    }
    await skipGuides(page);
  }
}
const newLeader = await as("leader", PHONE);
await newLeader.goto(`${APP}/c/${clanId}`);
await guide(newLeader).waitFor();
await newLeader.keyboard.press("ArrowRight");
await guide(newLeader).getByText("2 of").waitFor();
await newLeader.keyboard.press("Escape");
await guide(newLeader).waitFor({ state: "detached" });
check(true, "the guide works from the keyboard");
await skipGuides(newLeader);

for (const [size, options] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
  const leader = await as("leader", options);
  for (const [path, name] of [["", "war"], ["/resources", "resources"], ["/snipe", "snipe"], ["/members", "members"], ["/clan", "clan"]]) {
    await leader.goto(`${APP}/c/${clanId}${path}`);
    await shot(leader, `${name}-${size}`);
    await leader.screenshot({ path: `${OUT}/${name}-${size}-full.png`, fullPage: true });
  }
  await leader.goto(`${APP}/c/${clanId}/members`);
  await leader.getByRole("button", { name: "Tamsin" }).filter({ visible: true }).first().click();
  await shot(leader, `member-detail-${size}`);
  const plain = await as("member", options);
  await plain.goto(`${APP}/c/${clanId}`);
  await shot(plain, `member-war-${size}`, true);
  await plain.goto(`${APP}/c/${clanId}/members`);
  await shot(plain, `member-members-${size}`);
  check((await plain.getByText("Winders").count()) === 0, `a member sees no one's resources (${size})`);
}

/* Plan and call a snipe */
const leader = await as("leader", DESKTOP);
await leader.goto(`${APP}/c/${clanId}/snipe`);
await leader.getByRole("heading", { name: "Yes, you can take this day" }).waitFor();
await leader.getByLabel("They might add").fill("50m");
await leader.getByRole("heading", { name: "Not enough yet" }).waitFor();
check(true, "a big enough rival turns the answer to no");
await shot(leader, "snipe-short-desktop");
await leader.getByLabel("They might add").fill("300k");
await leader.getByRole("button", { name: "Call this snipe" }).click();
await leader.getByText("Snipe called.").waitFor();
const chosen = await leader.getByRole("checkbox", { checked: true }).first().getAttribute("aria-label");
check(Boolean(chosen), `the snipe is called, starting with ${chosen}`);
await leader.locator("html").evaluate((el) => el.classList.remove("dark"));
await leader.waitForTimeout(4_500);
await shot(leader, "snipe-light-desktop", true);
await leader.goto(`${APP}/c/${clanId}`);
await leader.locator("html").evaluate((el) => el.classList.remove("dark"));
await shot(leader, "war-light-desktop", true);

// Handing the clan over, and removing people.
await owner.goto(`${APP}/c/${new URL(owner.url()).pathname.split("/")[2]}/clan`);
await owner.getByLabel("New owner").selectOption({ label: "Tamsin (leader)" });
await shot(owner, "clan-desktop", true);
await owner.getByRole("button", { name: "Transfer", exact: true }).click();
await owner.getByRole("heading", { name: "Make Tamsin the owner?" }).waitFor();
await shot(owner, "transfer-desktop");
await owner.getByRole("button", { name: "Make Tamsin the owner" }).click();
await owner.getByText("You're a leader here.").waitFor();
check((await owner.getByText("Transfer ownership").count()) === 0, "the clan is transferred, and the old owner stays on as a leader");
await owner.getByRole("link", { name: "Members" }).first().click();
await owner.getByRole("button", { name: "Finch", exact: false }).filter({ visible: true }).first().click();
await owner.getByRole("button", { name: "Remove from clan" }).click();
await owner.getByRole("heading", { name: "Remove Finch?" }).waitFor();
await shot(owner, "remove-desktop");
await owner.getByRole("button", { name: "Remove", exact: true }).click();
await owner.getByText("Finch was removed").waitFor();
await settle(owner);
check((await owner.getByRole("button", { name: "Manage Finch" }).count()) === 0, "a leader removes a player");
await owner.getByRole("button", { name: "Tamsin", exact: false }).filter({ visible: true }).first().click();
check((await owner.getByRole("button", { name: "Remove from clan" }).count()) === 0, "but not the owner");
await owner.keyboard.press("Escape");

// The game's roster, answered by test/browser/game-service.ts. Skipped when the server runs without it.
if (await owner.getByText("Your clan in the game").count()) {
  await owner.getByLabel("Link to your clan on forgemaster.pro").fill("https://example.test/clan.html#k=000000000000c1a5");
  await owner.getByRole("button", { name: "Look it up" }).click();
  await owner.getByRole("button", { name: "Match 3 with the same name" }).click({ timeout: 20_000 });
  await owner.getByText("3 of 5 players are matched").waitFor();
  await owner.getByRole("button", { name: "Add 2 who aren't here" }).click();
  await owner.getByText("5 of 5 players are matched").waitFor();
  check((await owner.getByText("Server 12").filter({ visible: true }).count()) > 0, "the clan's server fills in from its record");
  await owner.getByText(/Updating/).waitFor({ state: "detached", timeout: 30_000 });
  await shot(owner, "game-clan-desktop");
  await owner.getByRole("button", { name: "See the roster" }).click();
  check((await owner.getByRole("dialog").getByText("Quill").count()) > 0, "a clan's roster comes in by its link, and players are matched");
  await shot(owner, "game-roster-desktop");
  await owner.keyboard.press("Escape");
  await owner.getByRole("link", { name: "My resources" }).first().click();
  await owner.getByText("Forge level is 28 in the game, and 1 here.").waitFor({ timeout: 20_000 });
  await shot(owner, "game-build-desktop");
  await owner.getByRole("button", { name: "Use the game's numbers" }).click();
  check((await owner.getByLabel("Forge level", { exact: true }).inputValue()) === "28", "the game's numbers go in when asked, not by themselves");
  await owner.getByText("It matches what's entered here.").waitFor();
  await owner.getByRole("button", { name: "Save" }).filter({ visible: true }).first().click();
  await owner.getByText("Saved. Your leaders can see it now.").waitFor();

  await owner.getByRole("link", { name: "War", exact: true }).first().click();
  if (await owner.getByText("Clan battle").waitFor({ timeout: 5_000 }).then(() => true, () => false)) {
    await shot(owner, "battle-link-desktop");
    await owner.getByLabel("Link to the clan you're facing").fill("https://example.test/clan.html#k=0000000000000b1a");
    await owner.getByRole("button", { name: "Predict it" }).click();
    await owner.getByText("Clan battle against Grimhollow").waitFor({ timeout: 20_000 });
    await owner.getByText("chance of winning, estimated").waitFor({ timeout: 20_000 });
    check((await owner.getByText("+2,400%").count()) === 1 && (await owner.getByText("+2,600%").count()) === 1, "the clan faced is linked, and both clans' war tech counts");
    await owner.getByRole("button", { name: "What this estimate rests on" }).click();
    await shot(owner, "battle-desktop");
    const phone = owner.viewportSize()!;
    await owner.setViewportSize({ width: 390, height: 844 });
    check(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the prediction fits on a phone");
    await shot(owner, "battle-phone");
    await owner.setViewportSize(phone);
    await owner.getByRole("button", { name: "Unlink this clan" }).click();
    await owner.getByLabel("Link to the clan you're facing").waitFor();
  }
}

await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join("\n")}` : "\nAll good");
process.exit(problems.length ? 1 : 0);
