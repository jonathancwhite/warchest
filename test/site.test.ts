import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../server/migrate.js";
import { createSite } from "../server/site.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("sign-in", () => {
  const ORIGIN = "http://localhost:5180";
  let pool: pg.Pool;
  let site: ReturnType<typeof createSite>;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await migrate(pool);
    await pool.query(`DELETE FROM "user" WHERE email = 'nora@example.com'`);
    site = createSite(pool);
  });
  afterAll(() => pool.end());

  const post = (path: string, json: unknown, cookie = "", origin = ORIGIN) =>
    site.request(ORIGIN + path, { method: "POST", headers: { "content-type": "application/json", origin, cookie }, body: JSON.stringify(json) });

  it("signs up, keeps the session in a cookie the page can't read, and signs in again", async () => {
    const signUp = await post("/api/auth/sign-up/email", { name: "Nora", email: "nora@example.com", password: "correct horse battery" });
    expect(signUp.status).toBe(200);
    const setCookie = signUp.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const cookie = setCookie.split(";")[0];
    const me = await site.request(`${ORIGIN}/api/me`, { headers: { cookie } });
    expect(await me.json()).toMatchObject({ user: { name: "Nora", email: "nora@example.com" }, clans: [] });
    expect((await post("/api/clans", { name: "Night Shift", playerName: "Nora" }, cookie)).status).toBe(201);

    expect((await post("/api/auth/sign-in/email", { email: "nora@example.com", password: "wrong password" })).status).toBe(401);
    expect((await post("/api/auth/sign-in/email", { email: "nora@example.com", password: "correct horse battery" })).status).toBe(200);
    const { rows } = await pool.query('SELECT password FROM account a JOIN "user" u ON u.id = a."userId" WHERE u.email = $1', ["nora@example.com"]);
    expect(rows[0].password).not.toContain("correct horse");
  });
  it("takes a delete that arrives as http from the host's proxy, and refuses one from another site", async () => {
    const signIn = await post("/api/auth/sign-in/email", { email: "nora@example.com", password: "correct horse battery" });
    const cookie = signIn.headers.get("set-cookie")!.split(";")[0];
    const remove = (origin: string) => site.request("http://10.0.0.7:8080/api/clans/00000000-0000-4000-8000-000000000000", { method: "DELETE", headers: { origin, cookie } });
    expect((await remove(ORIGIN)).status).toBe(404);
    expect((await remove("https://elsewhere.example")).status).toBe(403);
  });
  it("deletes an account with everything in it, but not while it owns a clan", async () => {
    const signIn = await post("/api/auth/sign-in/email", { email: "nora@example.com", password: "correct horse battery" });
    const cookie = signIn.headers.get("set-cookie")!.split(";")[0];
    const remove = (password: string) => post("/api/auth/delete-user", { password }, cookie);
    expect(await (await remove("correct horse battery")).json()).toMatchObject({ message: expect.stringContaining("You own a clan") });
    await pool.query("DELETE FROM clans WHERE name = 'Night Shift'");
    expect((await remove("wrong password")).status).toBe(400);
    expect((await remove("correct horse battery")).status).toBe(200);
    expect((await pool.query(`SELECT 1 FROM "user" WHERE email = 'nora@example.com'`)).rowCount).toBe(0);
  });
  it("sends security headers", async () => {
    const response = await site.request(`${ORIGIN}/api/health`);
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
