/** Opens the built demo the way a locked-down page host would: in a sandboxed frame under a strict policy. */
import { createServer } from "node:http";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import chromium from "@sparticuz/chromium";
import { chromium as browserType } from "playwright-core";

const OUT = process.env.OUT ?? "/tmp/demo-shots";
mkdirSync(OUT, { recursive: true });
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff" };
const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src data: blob:; connect-src 'self'";
const host = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0]!;
  if (path === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><meta name=viewport content="width=device-width"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts allow-same-origin" src="/p/index.html"></iframe>');
  const file = join("dist/demo", path === "/p/index.html" ? "demo.html" : path.replace("/p/", ""));
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[extname(file)] ?? "text/plain", "content-security-policy": csp }).end(readFileSync(file));
}).listen(8993);

const problems: string[] = [];
const browser = await browserType.launch({ executablePath: await chromium.executablePath(), args: chromium.args.filter((a) => a !== "--single-process"), headless: true });
for (const [name, options] of Object.entries({
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "America/Chicago" },
  desktop: { viewport: { width: 1360, height: 860 }, timezoneId: "America/Chicago" },
})) {
  const page = await (await browser.newContext(options)).newPage();
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/favicon/.test(m.text() + m.location().url) && problems.push(`${name}: ${m.text()}`));
  await page.goto("http://localhost:8993/");
  const f = page.frameLocator("iframe");
  const shot = async (n: string) => {
    await page.waitForTimeout(500);
    const wide = await page.frames()[1]!.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) problems.push(`${name} ${n}: ${wide}px too wide`);
    await page.screenshot({ path: `${OUT}/${n}-${name}.png` });
  };
  const nav = (label: string) => f.locator("nav:visible, aside:visible").getByRole("link", { name: label }).first().click();
  await f.getByRole("heading", { name: /War against/ }).waitFor();
  await shot("war");
  await nav("Snipe");
  await f.getByRole("heading", { name: /you can take this day|short/i }).first().waitFor();
  await shot("snipe");
  await nav("Members"); await shot("members");
  await nav(name === "phone" ? "Resources" : "My resources"); await shot("resources");
  await nav("Clan"); await shot("clan");
  await f.getByRole("radio", { name: "Owner" }).click(); await shot("owner-war");
  await f.getByRole("radio", { name: "Member" }).click(); await shot("member-war");
  if (await f.getByRole("link", { name: /Snipe/ }).count()) problems.push(`${name}: a plain member sees Snipe planning`);
}
await browser.close();
host.close();
console.log(problems.length ? problems.join("\n") : "Demo is good");
process.exit(problems.length ? 1 : 0);
