import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GameBusy, GameNotFound, GameUnreadable, type GameConnector } from "../server/game/connector.js";
import { memoryGameStore, pgGameStore, type GameStore, type Ties } from "../server/game/gameStore.js";
import { ALLOWED_PER_MINUTE, createLookup, FRESH, NEW_RECORDS, READS } from "../server/game/lookup.js";
import { recordsConnector } from "../server/game/records.js";
import { migrate } from "../server/migrate.js";

const url = process.env.TEST_DATABASE_URL;
if (url && !/test/.test(new URL(url).pathname)) throw new Error("TEST_DATABASE_URL has to name a test database: the tests empty it");
const pool = url ? new pg.Pool({ connectionString: url }) : null;
beforeAll(async () => void (pool && (await migrate(pool))));
afterAll(() => pool?.end());

const START = Date.parse("2026-12-23T18:00:00Z");
let clock = START;
const now = () => new Date(clock);
let watched: Ties;
const stores: [string, () => Promise<GameStore>][] = [["memory", async () => memoryGameStore(now, () => watched)]];
if (pool)
  stores.push([
    "postgres",
    async () => {
      await pool.query("TRUNCATE game_cache, game_jobs, game_reads, clans CASCADE");
      await pool.query("UPDATE game_state SET paused_until = NULL, failures = 0");
      return { ...pgGameStore(pool, now), watched: async () => watched, tidy: async () => {} };
    },
  ]);

const playersOf = (clan: string) => Array.from({ length: 50 }, (_, i) => `${clan}-${i}`);
/** A stand-in for the source: clans of 50 with records an hour old, and a note of when each read came in. */
function standIn() {
  const reads: { at: number; what: string }[] = [];
  const trouble: { next?: () => Error | null } = {};
  const connector: GameConnector = {
    async read(kind, id) {
      reads.push({ at: clock, what: `${kind}/${id}` });
      const error = trouble.next?.();
      if (error) throw error;
      if (id === "nobody") throw new GameNotFound();
      const asOf = new Date(clock - 3_600_000).toISOString();
      const data = kind === "clan"
        ? { name: `Clan ${id}`, techPercent: null, asOf, members: playersOf(id).map((id) => ({ id, name: id, role: null, power: 1 })) }
        : { name: id, forgeLevel: 20, skills: [], asOf };
      return data as never;
    },
  };
  return { reads, trouble, connector };
}
/** The most reads that ever fell inside one minute. */
const busiest = (reads: { at: number }[]) => Math.max(0, ...reads.map((r) => reads.filter((x) => x.at >= r.at && x.at < r.at + 60_000).length));

describe.each(stores)("game lookup (%s)", (_name, makeStore) => {
  let store: GameStore;
  let game: ReturnType<typeof standIn>;
  beforeEach(async () => {
    clock = START;
    watched = { clans: [], players: [], lineups: [] };
    store = await makeStore();
    game = standIn();
  });
  const server = () => createLookup({ store, connector: game.connector, now });
  /** Runs several servers side by side on a made-up clock, each doing three things at once. */
  async function run(servers: ReturnType<typeof server>[], forMs: number, until?: () => boolean) {
    const workers = servers.flatMap((s) => [0, 1, 2].map(() => ({ s, at: clock })));
    const end = clock + forMs;
    while (!until?.()) {
      const next = workers.reduce((a, b) => (b.at < a.at ? b : a));
      if (next.at > end) break;
      clock = Math.max(clock, next.at);
      const wait = await next.s.step();
      next.at = clock + (wait ? Math.min(wait, 5_000) : 150);
    }
  }

  it("never passes the limit, however many servers and clans there are", async () => {
    const servers = [server(), server()];
    for (const id of ["a", "b", "c", "d"]) await servers[0]!.clan(id, playersOf(id));
    await run(servers, 6 * 60_000);
    expect(game.reads).toHaveLength(4 * 51);
    expect(busiest(game.reads)).toBeLessThanOrEqual(READS.limit);
    expect(READS.limit).toBeLessThan(ALLOWED_PER_MINUTE);
    // One by one, too: never a handful at once.
    const times = game.reads.map((r) => r.at).sort((a, b) => a - b);
    expect(Math.min(...times.slice(1).map((t, i) => t - times[i]!))).toBeGreaterThanOrEqual(READS.gapMs);
  }, 60_000);

  it("holds when many servers ask for the last reads at the same moment", async () => {
    const answers = await Promise.all(Array.from({ length: 80 }, () => store.permit(READS.limit, READS.windowMs)));
    expect(answers.filter((a) => a.ok)).toHaveLength(READS.limit);
  });

  it("has a clan of 50 whole in under a minute and a half", async () => {
    const s = server();
    expect(await s.clan("a", playersOf("a"))).toMatchObject({ copy: null, updating: true });
    await run([s], 5 * 60_000, () => game.reads.length === 51);
    const seconds = (clock - START) / 1_000;
    expect(seconds).toBeGreaterThan(60);
    expect(seconds).toBeLessThan(90);
    const clan = await s.clan("a", playersOf("a"));
    expect(clan).toMatchObject({ updating: false, buildsLeft: 0 });
    expect(clan.builds).toHaveLength(50);
  }, 30_000);

  it("reads a thing once, however many people ask", async () => {
    const servers = [server(), server()];
    await Promise.all(Array.from({ length: 20 }, (_, i) => servers[i % 2]!.clan("a", playersOf("a"))));
    await run(servers, 3 * 60_000);
    expect(new Set(game.reads.map((r) => r.what)).size).toBe(game.reads.length);
  }, 30_000);

  it("answers with the saved copy while a new one is on its way", async () => {
    const s = server();
    await s.clan("a", playersOf("a"));
    await run([s], 3 * 60_000);
    const before = game.reads.length;
    clock += NEW_RECORDS - 3_600_000;
    const clan = await s.clan("a", playersOf("a"));
    expect(clan.copy?.data?.name).toBe("Clan a");
    expect(clan.updating).toBe(true);
    await run([s], 60_000);
    // Only the roster is old by now. Our copies of the builds keep for longer.
    expect(game.reads).toHaveLength(before + 1);
  }, 30_000);

  it("doesn't ask again before the source can have anything new, even on Refresh", async () => {
    const s = server();
    await s.clan("a", playersOf("a"));
    await run([s], 3 * 60_000);
    clock += FRESH.clan;
    expect(await s.clan("a", playersOf("a"), { refresh: true })).toMatchObject({ updating: false, buildsLeft: 0 });
    clock += NEW_RECORDS;
    expect(await s.clan("a", playersOf("a"), { refresh: true })).toMatchObject({ updating: true, buildsLeft: 50 });
  }, 30_000);
  it("reads builds only for the players it is asked about", async () => {
    const s = server();
    await s.clan("a", ["a-1", "a-2"]);
    await run([s], 60_000);
    expect(game.reads.map((r) => r.what).sort()).toEqual(["clan/a", "player/a-1", "player/a-2"]);
  });
  it("skips a record it can't read, without holding up the rest", async () => {
    const s = server();
    let first = true;
    game.trouble.next = () => (first ? ((first = false), new GameUnreadable("odd")) : null);
    await s.clan("a", ["a-1"]);
    await run([s], 10_000);
    expect(game.reads.map((r) => r.what)).toEqual(["clan/a", "player/a-1"]);
  });

  it("puts someone who is waiting ahead of upkeep, and keeps room for them", async () => {
    const s = server();
    watched = { clans: ["x", "y", "z"], players: ["x", "y", "z"].flatMap(playersOf), lineups: [] };
    await s.upkeep();
    await run([s], 50_000);
    const upkeep = game.reads.length;
    expect(upkeep).toBe(READS.upkeep);
    await s.clan("a", playersOf("a"));
    await run([s], 6_000);
    expect(game.reads.length).toBeGreaterThan(upkeep);
    expect(game.reads.slice(upkeep).every((r) => r.what.startsWith("clan/a") || r.what.startsWith("player/a"))).toBe(true);
  }, 30_000);

  it("backs off when the game has trouble, and counts every try", async () => {
    const s = server();
    await s.clan("a", playersOf("a"));
    let left = 3;
    game.trouble.next = () => (left-- > 0 ? new Error("down") : null);
    await run([s], 10 * 60_000, () => game.reads.length === 4);
    const gaps = game.reads.slice(1).map((r, i) => r.at - game.reads[i]!.at);
    expect(gaps[0]).toBeGreaterThanOrEqual(15_000);
    expect(gaps[1]).toBeGreaterThanOrEqual(30_000);
    expect(gaps[2]).toBeGreaterThanOrEqual(60_000);
    expect((await store.copies("clan", ["a"]))[0]?.data?.name).toBe("Clan a");
  });
  it("counts reads that fail together as one failure", async () => {
    const slow = createLookup({ store: { ...store, permit: async () => ({ ok: true }) }, connector: { read: async () => { await new Promise((done) => setTimeout(done, 5)); throw new Error("down"); } }, now });
    await slow.clan("a", ["a-1", "a-2"]);
    await Promise.all([slow.step(), slow.step(), slow.step()]);
    expect(await store.pausedFor()).toBeLessThanOrEqual(30_000);
  });
  it("waits as long as the game asks it to", async () => {
    const s = server();
    await s.clan("a", playersOf("a"));
    let first = true;
    game.trouble.next = () => (first ? ((first = false), new GameBusy(5 * 60_000)) : null);
    await run([s], 1_000);
    expect(await s.clan("a", [])).toMatchObject({ updating: true, stuck: true });
    await run([s], 10 * 60_000, () => game.reads.length === 2);
    expect(await s.clan("a", [])).toMatchObject({ updating: false, stuck: false });
    expect(game.reads[1]!.at - game.reads[0]!.at).toBeGreaterThanOrEqual(5 * 60_000);
  });
  it("gives up on one thing after five tries, and keeps the old copy", async () => {
    const s = server();
    await store.save("player", "p", { name: "Old", forgeLevel: 1, skills: [], asOf: null });
    clock += FRESH.player;
    await s.player("p");
    game.trouble.next = () => new Error("down");
    await run([s], 3 * 3_600_000);
    expect(game.reads).toHaveLength(5);
    expect((await store.copies("player", ["p"]))[0]?.data?.name).toBe("Old");
  }, 30_000);

  it("takes one thing at a time, however short the line is", async () => {
    // What Postgres knows about the table decides how it runs the query. With one row it used to lock the whole line.
    await store.enqueue("lineup", ["a"], 0);
    await pool?.query("VACUUM ANALYZE game_jobs");
    await store.enqueue("lineup", ["b", "c"], 0);
    const taken = [];
    for (let job; (job = await store.take(90_000)); ) taken.push(job.id);
    expect(taken).toEqual(["a", "b", "c"]);
  });

  it("reads both clans of a battle with one read each, within the same limit", async () => {
    const servers = [server(), server()];
    await servers[0]!.clan("a", playersOf("a"));
    expect(await servers[0]!.battle(["a", "b"])).toMatchObject({ copies: [], waiting: expect.arrayContaining(["a", "b"]) });
    await servers[1]!.battle(["a", "b"]);
    await run(servers, 3 * 60_000);
    expect(game.reads.map((r) => r.what).filter((w) => w.startsWith("lineup"))).toHaveLength(2);
    expect(busiest(game.reads)).toBeLessThanOrEqual(READS.limit);
    expect(await servers[1]!.battle(["a", "b"])).toMatchObject({ waiting: [], copies: { length: 2 } });
  }, 30_000);

  it("stops reading for a clan that is gone", async () => {
    const s = server();
    await s.clan("a", ["a-1", "a-2"]);
    await s.battle(["a", "b"]);
    await pool?.query("DELETE FROM clans");
    const kept = _name === "postgres" ? pgGameStore(pool!, now) : store;
    await kept.tidy();
    await run([s], 60_000);
    expect(game.reads).toHaveLength(0);
  });

  it("remembers that an id doesn't exist", async () => {
    const s = server();
    await s.clan("nobody", []);
    await run([s], 10_000);
    expect(await s.clan("nobody", [])).toMatchObject({ copy: { data: null }, updating: false });
    clock += 30 * 60_000;
    await s.clan("nobody", []);
    await run([s], 10_000);
    expect(game.reads).toHaveLength(1);
  });
});

describe("reading records", () => {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  beforeEach(() => void asked.splice(0));
  const source = (body: unknown, status = 200, headers: Record<string, string> = { "content-type": "application/json" }) =>
    recordsConnector({ clan: "http://source.test/c/{key}.json", player: "http://source.test/p/{key}.json", lineup: "http://source.test/l/{key}.json" }, (async (url: string, init: RequestInit) => {
      asked.push({ url, headers: init.headers as Record<string, string> });
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
    }) as typeof fetch);
  const signal = new AbortController().signal;

  it("reads a clan in one request, and leaves out players who hide", async () => {
    const list = [["00000000000000aa", "Quill", "Leader", 9e15, 4, 12], ["00000000000000ab", null, "R4", 5, 3, 1], [null, "Orrin"], ["00000000000000ac", "Rook", null, null]];
    expect(await source({ name: "Ember", tech: 0.41349, server: 12, fetched_at: "2026-12-23T12:00:00+00:00", list, more: 1 }).read("clan", "00000000000000cc", signal)).toEqual({
      name: "Ember", techPercent: 41.3, server: 12, asOf: "2026-12-23T12:00:00.000Z",
      members: [{ id: "00000000000000aa", name: "Quill", role: "Leader", power: 9e15 }, { id: "00000000000000ac", name: "Rook", role: null, power: null }],
    });
    expect(asked).toEqual([{ url: "http://source.test/c/00000000000000cc.json", headers: { accept: "application/json", "user-agent": "Warchest" } }]);
  });
  it("reads a player's levels as players see them, by the names players know", async () => {
    const skills = [{ skill: "RainOfArrows", level: 2, ascension: 0 }, { skill: "CannonBarrage", level: 0 }, { skill: "SomethingNew", level: 4 }];
    expect(await source({ name: "Quill", forge_level: 23, fetched_at: "2026-12-23T09:00:00+00:00", skills }).read("player", "p", signal)).toEqual({
      name: "Quill", forgeLevel: 24, asOf: "2026-12-23T09:00:00.000Z",
      skills: [{ key: "arrowRain", name: "Arrow Rain", level: 3 }, { key: "cannonBarrage", name: "Cannon Barrage", level: 1 }, { key: null, name: "Something New", level: 5 }],
    });
    expect(await source({ name: "Bare" }).read("player", "p", signal)).toEqual({ name: "Bare", forgeLevel: null, asOf: null, skills: [] });
  });
  it("reads a whole clan's fighters, with war tech and members nobody has seen", async () => {
    const stats = { AttackSpeed: 1.2, CriticalChance: 0.5, AttackRange: 3, MoveSpeed: 1, SomethingNew: 9, BlockChance: "?" };
    const members = [["aa", "Quill", 9e15, "9_Weapon_4", 3e14, 2e15, stats, 1, []], ["ab", "Rook", 4e15, "9_Weapon_3", 1e14, 8e14, {}], ["ac", "Finch", 7e14, null], "?"];
    const { fighters, ...rest } = await source({ name: "Ember", server: 12, n: 5, war: [52, 51], war_at: "2026-12-23T12:00:00+00:00", members, others: [5e14], at: "2026-12-23T09:00:00+00:00" }).read("lineup", "c", signal);
    expect(rest).toEqual({ name: "Ember", server: 12, members: 5, others: [5e14, 7e14], war: { damage: 52, health: 51 }, techAsOf: "2026-12-23T12:00:00.000Z", asOf: "2026-12-23T09:00:00.000Z" });
    expect(fighters).toHaveLength(2);
    expect(fighters[0]).toMatchObject({ name: "Quill", ranged: true, attackSpeed: 1.2, critChance: 0.5, range: 3, blockChance: 0 });
    expect(fighters[1]).toMatchObject({ name: "Rook", ranged: false, attackSpeed: 0 });
    expect(await source({ name: "Bare", n: 0, war: null, members: [] }).read("lineup", "c", signal)).toMatchObject({ war: null, asOf: null, others: [] });
  });
  it("tells missing, hidden, busy, unreadable and broken apart", async () => {
    await expect(source({}, 404).read("player", "p", signal)).rejects.toBeInstanceOf(GameNotFound);
    await expect(source({ hidden: true, name: "Quill" }).read("player", "p", signal)).rejects.toBeInstanceOf(GameNotFound);
    await expect(source({}, 429, { "retry-after": "120" }).read("player", "p", signal)).rejects.toMatchObject({ retryAfterMs: 120_000 });
    await expect(source({}, 500).read("player", "p", signal)).rejects.toThrow("500");
    await expect(source({ nothing: 1 }).read("clan", "c", signal)).rejects.toBeInstanceOf(GameUnreadable);
  });
  it("stays away for hours when it is turned away", async () => {
    const hours = { retryAfterMs: 6 * 3_600_000 };
    await expect(source({}, 403).read("clan", "c", signal)).rejects.toMatchObject(hours);
    await expect(source("<html>Are you human?</html>", 200, { "content-type": "text/html" }).read("clan", "c", signal)).rejects.toMatchObject(hours);
  });
});
