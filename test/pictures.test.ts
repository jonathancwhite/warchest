import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { fetchPictures, readAddresses, type Picture } from "../server/game/pictures.js";
import { memoryStore } from "../server/memoryStore.js";
import { PICTURES } from "../shared/api.js";

const addresses = new Map([["egg-epic", "http://art.test/1"], ["egg-rare", "http://art.test/2"], ["skill-meat", "http://art.test/3"]]);
function source(answer: (url: string) => Response) {
  const asked: string[] = [];
  const kept = new Map<string, Picture>();
  let permits = 0;
  return {
    asked, kept, permits: () => permits,
    run: (saved: string[] = []) => fetchPictures({
      addresses, saved: new Set(saved), save: async (name, picture) => void kept.set(name, picture), wait: async () => {},
      store: { permit: async () => (permits++ % 2 ? { ok: true } : { ok: false, waitMs: 5 }), trouble: async () => 0 },
      request: (async (url: string) => (asked.push(url), answer(url))) as typeof fetch,
    }),
  };
}
const webp = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/webp" } });

describe("pictures", () => {
  it("knows every egg and skill", () => expect(PICTURES).toHaveLength(9 + 27));
  it("copies only what is missing, once each, and waits its turn", async () => {
    const s = source(webp);
    await s.run(["egg-rare"]);
    expect(s.asked).toEqual(["http://art.test/1", "http://art.test/3"]);
    expect(s.permits()).toBe(4);
    expect(s.kept.get("skill-meat")).toEqual({ type: "image/webp", bytes: new Uint8Array([1, 2, 3]) });
  });
  it("skips a missing one, and stops when it is turned away", async () => {
    const missing = source((url) => (url.endsWith("1") ? new Response("", { status: 404 }) : webp()));
    await missing.run();
    expect([...missing.kept.keys()]).toEqual(["egg-rare", "skill-meat"]);
    const page = source(() => new Response("<html>", { headers: { "content-type": "text/html" } }));
    await expect(page.run()).rejects.toThrow("egg-epic answered 200 text/html");
    expect(page.asked).toHaveLength(1);
  });
  it("reads its addresses, and drops names it doesn't use", () => {
    expect([...readAddresses('{"egg-epic":"https://art.test/e.webp","other":"https://art.test/o.webp"}')]).toEqual([["egg-epic", "https://art.test/e.webp"]]);
    expect(readAddresses(undefined).size).toBe(0);
    expect(() => readAddresses('{"egg-epic":"file:///etc/passwd"}')).toThrow();
  });
  it("serves its own copies", async () => {
    const app = createApp({ store: memoryStore(), getUser: async () => null, pictures: new Map([["egg-epic", { type: "image/webp", bytes: new Uint8Array([7]) }]]) });
    expect(await (await app.request("/api/pictures")).json()).toEqual(["egg-epic"]);
    const picture = await app.request("/api/pictures/egg-epic");
    expect(picture.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(new Uint8Array([7]));
    expect((await app.request("/api/pictures/egg-rare")).status).toBe(404);
  });
});
