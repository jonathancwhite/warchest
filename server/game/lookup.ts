import { GameBusy, GameNotFound, GameUnreadable, type GameConnector, type GameData, type GameKind } from "./connector.js";
import type { Copy, GameStore, Priority } from "./gameStore.js";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** The source allows this many reads in any minute, for the whole site. */
export const ALLOWED_PER_MINUTE = 50;
/** We stay below it, over a window a little longer than a minute, to cover requests that arrive late. */
export const READS = {
  limit: 45,
  windowMs: 65 * SECOND,
  /** Upkeep stops here, so people who are waiting have room. */
  upkeep: 30,
  /** Reads go out one by one at this pace. The source turns away a handful at once, even below the limit. */
  gapMs: 1.5 * SECOND,
};

/** How old a copy may be before it is read again. */
export const FRESH: Record<GameKind, number> = { clan: HOUR, player: 3 * HOUR, lineup: HOUR };
/** "Refresh" reads copies older than this. */
const REFRESH: Record<GameKind, number> = { clan: 10 * MINUTE, player: 30 * MINUTE, lineup: 10 * MINUTE };
/** The source makes new records every few hours. One younger than this can't have changed yet, so it isn't read again. */
export const NEW_RECORDS = 3 * HOUR;
/** Clans someone opened in the last two days are kept up to date even when nobody is looking. */
const WATCH = { openedWithin: 48 * HOUR, clan: 3 * HOUR, player: 6 * HOUR, lineup: 3 * HOUR, every: 5 * MINUTE };
/** An id the source doesn't know is asked about again after this. */
const MISSING = 3 * HOUR;
const LOCK = 90 * SECOND;
const TIMEOUT = 20 * SECOND;
const TRIES = 5;

export type Lookup = ReturnType<typeof createLookup>;

/**
 * Answers from saved copies and reads the source in the background, one line for the whole site.
 * Nothing outside this file may call the connector.
 */
export function createLookup({ store, connector, lineups = true, now = () => new Date() }: { store: GameStore; connector: GameConnector; /** False when the site has no address for lineups. */ lineups?: boolean; now?: () => Date }) {
  function old(copy: Copy | undefined, age: number) {
    if (!copy) return true;
    const since = +now() - +copy.fetchedAt;
    if (!copy.data) return since >= Math.max(age, MISSING);
    return since >= age && (!copy.data.asOf || +now() - Date.parse(copy.data.asOf) >= NEW_RECORDS);
  }

  /** Puts the copies that are too old in line. */
  async function want(kind: GameKind, ids: string[], priority: Priority, age = FRESH[kind]) {
    const saved = new Map((await store.copies(kind, ids)).map((c) => [c.id, c as Copy]));
    await store.enqueue(kind, ids.filter((id) => old(saved.get(id), age)), priority);
  }

  /** The source has had trouble for a while, so nothing new comes in soon. */
  const stuck = async () => (await store.pausedFor()) > MINUTE;

  return {
    /** The saved clan and the builds of these players, at once. Reads what is old again behind the scenes. */
    async clan(id: string, players: string[], { refresh = false } = {}) {
      const age = refresh ? REFRESH : FRESH;
      await want("clan", [id], 0, age.clan);
      const [copy] = await store.copies("clan", [id]);
      await want("player", players, 1, age.player);
      return {
        copy: copy ?? null,
        builds: await store.copies("player", players),
        updating: (await store.waiting("clan", [id])).length > 0,
        buildsLeft: (await store.waiting("player", players)).length,
        stuck: await stuck(),
      };
    },
    lineups,
    /** How these clans would line up in the brawl, from saved copies. */
    async battle(ids: string[], { refresh = false } = {}) {
      await want("lineup", ids, 0, (refresh ? REFRESH : FRESH).lineup);
      return { copies: await store.copies("lineup", ids), waiting: await store.waiting("lineup", ids), stuck: await stuck() };
    },
    /** The saved roster alone. Never causes a read. */
    async roster(id: string) {
      return (await store.copies("clan", [id]))[0]?.data?.members ?? [];
    },
    async player(id: string) {
      await want("player", [id], 1);
      const [copy] = await store.copies("player", [id]);
      return { copy: copy ?? null, updating: (await store.waiting("player", [id])).length > 0, stuck: await stuck() };
    },

    /** Does the next job. Answers how long to wait before asking again: 0 when there may be more to do now. */
    async step(): Promise<number> {
      const job = await store.take(LOCK);
      if (!job) return 2 * SECOND;
      const permit = await store.permit(job.priority === 2 ? READS.upkeep : READS.limit, READS.windowMs, READS.gapMs);
      if (!permit.ok) {
        await store.release(job);
        return permit.waitMs;
      }
      let data: GameData[GameKind] | null;
      try {
        data = await connector.read(job.kind, job.id, AbortSignal.timeout(TIMEOUT));
      } catch (error) {
        if (error instanceof GameUnreadable) {
          console.error("Game lookup:", error.message);
          if (job.attempts + 1 >= TRIES) await store.finish(job);
          else await store.release(job, { waitMs: HOUR });
          return 0;
        }
        if (!(error instanceof GameNotFound)) {
          console.error("Game lookup:", error instanceof Error ? error.message : error);
          // One failure slows the whole site down, and each one after it doubles the wait, up to half an hour.
          const wait = await store.trouble(error instanceof GameBusy ? error.retryAfterMs : 0);
          if (job.attempts + 1 >= TRIES) await store.finish(job);
          else await store.release(job, { waitMs: wait });
          return wait;
        }
        data = null;
      }
      await store.save(job.kind, job.id, data as never);
      await store.finish(job);
      await store.worked();
      return 0;
    },

    /** Keeps clans in use up to date, and forgets the ones that aren't. */
    async upkeep() {
      const { clans, players, lineups: battles } = await store.watched(new Date(+now() - WATCH.openedWithin));
      await want("clan", clans, 2, WATCH.clan);
      await want("player", players, 2, WATCH.player);
      if (lineups) await want("lineup", battles, 2, WATCH.lineup);
      await store.tidy();
    },

    /** Works through the line until stopped. Two at once, so one slow answer doesn't hold up the rest. */
    start(atOnce = 2) {
      let running = true;
      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const loop = async (work: () => Promise<number>) => {
        while (running) {
          const wait = await work().catch((error) => (console.error("Game lookup:", error instanceof Error ? error.message : error), 10 * SECOND));
          if (wait) await sleep(Math.min(wait, 5 * SECOND));
        }
      };
      for (let i = 0; i < atOnce; i++) void loop(() => this.step());
      let next = 0;
      void loop(async () => {
        if (Date.now() >= next) {
          next = Date.now() + WATCH.every;
          await this.upkeep();
        }
        return 5 * SECOND;
      });
      return () => void (running = false);
    },
  };
}
