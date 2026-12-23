import type pg from "pg";
import type { GameData, GameKind } from "./connector.js";

/** 0 is a person waiting for a clan, 1 the builds of that clan, 2 upkeep nobody is waiting for. */
export type Priority = 0 | 1 | 2;
export interface Job {
  kind: GameKind;
  id: string;
  priority: Priority;
  attempts: number;
}
export interface Copy<K extends GameKind = GameKind> {
  id: string;
  data: GameData[K] | null;
  fetchedAt: Date;
}
/** What the site here is tied to. Lineups are for clans in this week's war against a linked opponent. */
export interface Ties {
  clans: string[];
  players: string[];
  lineups: string[];
}
/** Wars that started longer ago than this are over, and so is the link to the clan you faced. */
export const WAR_OVER_MS = 8 * 86_400_000;
/** What the lookup keeps: saved copies, the waiting line, and the count of reads. Shared by every copy of the server. */
export interface GameStore {
  copies<K extends GameKind>(kind: K, ids: string[]): Promise<Copy<K>[]>;
  save<K extends GameKind>(kind: K, id: string, data: GameData[K] | null): Promise<void>;

  /** Adds to the line. Asking twice keeps one entry, at the more urgent of the two. */
  enqueue(kind: GameKind, ids: string[], priority: Priority): Promise<void>;
  waiting(kind: GameKind, ids: string[]): Promise<string[]>;
  /** The most urgent job nobody has. It comes back by itself if this server dies. */
  take(lockMs: number): Promise<Job | null>;
  release(job: Job, after?: { waitMs: number }): Promise<void>;
  finish(job: Job): Promise<void>;

  /** Counts one read if fewer than `limit` were made in the last `windowMs`, and none in the last `gapMs`. Otherwise says how long to wait. */
  permit(limit: number, windowMs: number, gapMs?: number): Promise<{ ok: true } | { ok: false; waitMs: number }>;
  /**
   * Holds every read back after a failure: a while the first time, twice as long each time after that, and at least as
   * long as the source asked for. Reads that fail together count as one failure. Answers how long.
   */
  trouble(askedMs?: number): Promise<number>;
  /** How much longer reads are held back. */
  pausedFor(): Promise<number>;
  worked(): Promise<void>;

  /** Game ids of clans here that someone opened since then, and players their members named. */
  watched(since: Date): Promise<Ties>;
  /** Drops copies of clans and players nobody here is tied to any more, and stops waiting for them. */
  tidy(): Promise<void>;
}

const BACKOFF = { first: 15_000, most: 30 * 60_000 };
function afterFailure(now: number, paused: number, failures: number, askedMs: number) {
  const together = paused > now;
  const count = together ? failures : failures + 1;
  const wait = together ? 0 : Math.min(BACKOFF.first * 2 ** (count - 1), BACKOFF.most);
  return { failures: count, paused: Math.max(paused, now + wait, now + askedMs) };
}

export function pgGameStore(pool: pg.Pool, clock?: () => Date): GameStore {
  // The database's own clock, so servers with different clocks still agree.
  const time = async (on: pg.Pool | pg.PoolClient) => clock?.() ?? (await on.query<{ t: Date }>("SELECT clock_timestamp() AS t")).rows[0]!.t;
  const later = (from: Date, ms: number) => new Date(+from + ms);
  return {
    async copies(kind, ids) {
      const { rows } = await pool.query('SELECT id, data, fetched_at AS "fetchedAt" FROM game_cache WHERE kind = $1 AND id = ANY($2::text[])', [kind, ids]);
      return rows;
    },
    async save(kind, id, data) {
      await pool.query(
        "INSERT INTO game_cache (kind, id, data, fetched_at) VALUES ($1, $2, $3, $4) ON CONFLICT (kind, id) DO UPDATE SET data = EXCLUDED.data, fetched_at = EXCLUDED.fetched_at",
        [kind, id, data === null ? null : JSON.stringify(data), await time(pool)],
      );
    },
    async enqueue(kind, ids, priority) {
      if (ids.length === 0) return;
      await pool.query(
        `INSERT INTO game_jobs (kind, id, priority, created_at, run_after) SELECT $1, x, $3, $4, $4 FROM unnest($2::text[]) x
         ON CONFLICT (kind, id) DO UPDATE SET priority = LEAST(game_jobs.priority, EXCLUDED.priority)`,
        [kind, [...new Set(ids)], priority, await time(pool)],
      );
    },
    async waiting(kind, ids) {
      const { rows } = await pool.query<{ id: string }>("SELECT id FROM game_jobs WHERE kind = $1 AND id = ANY($2::text[])", [kind, ids]);
      return rows.map((r) => r.id);
    },
    async take(lockMs) {
      const now = await time(pool);
      const { rows } = await pool.query<Job>(
        // Materialized, so it's picked once. As a plain subquery Postgres can run it again for each row, and lock jobs nobody works on.
        `WITH next AS MATERIALIZED (
           SELECT kind, id FROM game_jobs WHERE run_after <= $1 AND (locked_until IS NULL OR locked_until <= $1)
           ORDER BY priority, created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
         ) UPDATE game_jobs j SET locked_until = $2 FROM next WHERE j.kind = next.kind AND j.id = next.id RETURNING j.kind, j.id, j.priority, j.attempts`,
        [now, later(now, lockMs)],
      );
      return rows[0] ?? null;
    },
    async release(job, after) {
      await pool.query("UPDATE game_jobs SET locked_until = NULL, attempts = attempts + $4, run_after = COALESCE($3, run_after) WHERE kind = $1 AND id = $2", [
        job.kind, job.id, after ? later(await time(pool), after.waitMs) : null, after ? 1 : 0,
      ]);
    },
    async finish(job) {
      await pool.query("DELETE FROM game_jobs WHERE kind = $1 AND id = $2", [job.kind, job.id]);
    },
    async permit(limit, windowMs, gapMs = 0) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // One at a time across every server, so two can't both take the last read.
        const { rows: [state] } = await client.query<{ paused: Date | null }>("SELECT paused_until AS paused FROM game_state FOR UPDATE");
        const now = await time(client);
        if (state!.paused && state!.paused > now) {
          await client.query("COMMIT");
          return { ok: false, waitMs: +state!.paused - +now };
        }
        const { rows } = await client.query<{ at: Date }>("SELECT at FROM game_reads WHERE at > $1 ORDER BY at DESC LIMIT $2", [later(now, -windowMs), limit]);
        const wait = Math.max(rows.length >= limit ? +rows.at(-1)!.at + windowMs - +now : 0, rows[0] ? +rows[0].at + gapMs - +now : 0);
        if (wait > 0) {
          await client.query("COMMIT");
          return { ok: false, waitMs: wait };
        }
        await client.query("INSERT INTO game_reads (at) VALUES ($1)", [now]);
        await client.query("COMMIT");
        return { ok: true };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async trouble(askedMs = 0) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows: [state] } = await client.query<{ paused: Date | null; failures: number }>("SELECT paused_until AS paused, failures FROM game_state FOR UPDATE");
        const now = await time(client);
        const next = afterFailure(+now, state!.paused ? +state!.paused : 0, state!.failures, askedMs);
        await client.query("UPDATE game_state SET paused_until = $1, failures = $2", [new Date(next.paused), next.failures]);
        await client.query("COMMIT");
        return next.paused - +now;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async pausedFor() {
      const { rows: [state] } = await pool.query<{ paused: Date | null }>("SELECT paused_until AS paused FROM game_state");
      return state?.paused ? Math.max(0, +state.paused - +(await time(pool))) : 0;
    },
    async worked() {
      await pool.query("UPDATE game_state SET failures = 0 WHERE failures > 0");
    },
    async watched(since) {
      const lineups = await pool.query<{ id: string }>(`SELECT DISTINCT unnest(ARRAY[w.opponent_game_id, c.game_id]) AS id FROM wars w JOIN clans c ON c.id = w.clan_id WHERE w.opponent_game_id IS NOT NULL AND w.start > $2::date AND c.game_seen_at > $1`, [since, later(await time(pool), -WAR_OVER_MS)]);
      const { rows } = await pool.query<{ clan: string | null; player: string | null }>(
        `SELECT DISTINCT game_id AS clan, NULL AS player FROM clans WHERE game_id IS NOT NULL AND game_seen_at > $1
         UNION SELECT NULL, m.game_id FROM members m JOIN clans c ON c.id = m.clan_id WHERE m.game_id IS NOT NULL AND c.game_seen_at > $1`,
        [since],
      );
      return { clans: rows.flatMap((r) => r.clan ?? []), players: rows.flatMap((r) => r.player ?? []), lineups: lineups.rows.flatMap((r) => r.id ?? []) };
    },
    async tidy() {
      await pool.query("DELETE FROM game_reads WHERE at < $1", [later(await time(pool), -600_000)]);
      for (const table of ["game_cache", "game_jobs"]) {
        await pool.query(`DELETE FROM ${table} WHERE kind = 'clan' AND id NOT IN (SELECT game_id FROM clans WHERE game_id IS NOT NULL)`);
        await pool.query(`DELETE FROM ${table} WHERE kind = 'player' AND id NOT IN (SELECT game_id FROM members WHERE game_id IS NOT NULL)`);
        await pool.query(
          `DELETE FROM ${table} WHERE kind = 'lineup' AND id NOT IN (
             SELECT x FROM wars w JOIN clans c ON c.id = w.clan_id, unnest(ARRAY[w.opponent_game_id, c.game_id]) x
             WHERE w.opponent_game_id IS NOT NULL AND w.start > $1::date AND x IS NOT NULL)`,
          [later(await time(pool), -WAR_OVER_MS)],
        );
      }
    },
  };
}

/** The same in memory, for the demo and quick tests. `ties` says which clans and players the site knows. */
export function memoryGameStore(clock: () => Date, ties: (since: Date) => Ties): GameStore {
  const cache = new Map<string, Copy>();
  const jobs = new Map<string, Job & { createdAt: number; runAfter: number; lockedUntil: number }>();
  let reads: number[] = [];
  let [paused, failures] = [0, 0];
  const key = (kind: GameKind, id: string) => `${kind}/${id}`;
  return {
    async copies<K extends GameKind>(kind: K, ids: string[]) {
      return ids.flatMap((id) => (cache.get(key(kind, id)) as Copy<K> | undefined) ?? []);
    },
    async save(kind, id, data) {
      cache.set(key(kind, id), { id, data, fetchedAt: clock() });
    },
    async enqueue(kind, ids, priority) {
      for (const id of ids) {
        const job = jobs.get(key(kind, id));
        if (job) job.priority = Math.min(job.priority, priority) as Priority;
        else jobs.set(key(kind, id), { kind, id, priority, attempts: 0, createdAt: +clock(), runAfter: +clock(), lockedUntil: 0 });
      }
    },
    async waiting(kind, ids) {
      return ids.filter((id) => jobs.has(key(kind, id)));
    },
    async take(lockMs) {
      const now = +clock();
      const [job] = [...jobs.values()].filter((j) => j.runAfter <= now && j.lockedUntil <= now).sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt);
      if (!job) return null;
      job.lockedUntil = now + lockMs;
      return { kind: job.kind, id: job.id, priority: job.priority, attempts: job.attempts };
    },
    async release({ kind, id }, after) {
      const job = jobs.get(key(kind, id));
      if (!job) return;
      job.lockedUntil = 0;
      if (after) Object.assign(job, { attempts: job.attempts + 1, runAfter: +clock() + after.waitMs });
    },
    async finish({ kind, id }) {
      jobs.delete(key(kind, id));
    },
    async permit(limit, windowMs, gapMs = 0) {
      const now = +clock();
      if (paused > now) return { ok: false, waitMs: paused - now };
      reads = reads.filter((at) => at > now - windowMs);
      const wait = Math.max(reads.length >= limit ? reads[reads.length - limit]! + windowMs - now : 0, reads.length ? reads.at(-1)! + gapMs - now : 0);
      if (wait > 0) return { ok: false, waitMs: wait };
      reads.push(now);
      return { ok: true };
    },
    async trouble(askedMs = 0) {
      const now = +clock();
      ({ paused, failures } = afterFailure(now, paused, failures, askedMs));
      return paused - now;
    },
    async pausedFor() {
      return Math.max(0, paused - +clock());
    },
    async worked() {
      failures = 0;
    },
    async watched(since) {
      return ties(since);
    },
    async tidy() {
      const { clans, players, lineups } = ties(new Date(0));
      const keep = new Set([...clans.map((id) => key("clan", id)), ...players.map((id) => key("player", id)), ...lineups.map((id) => key("lineup", id))]);
      for (const map of [cache, jobs]) for (const k of map.keys()) if (!keep.has(k)) map.delete(k);
    },
  };
}
