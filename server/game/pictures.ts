import type pg from "pg";
import { z } from "zod";
import { PICTURES } from "../../shared/api.js";
import type { GameStore } from "./gameStore.js";
import { READS } from "./lookup.js";

export interface Picture {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}
const TYPES = ["image/webp", "image/png"];
const MAX_BYTES = 200_000;

/** Which picture is found where: `{"egg-epic": "https://..."}`. Names we don't use are left out. */
export function readAddresses(json: string | undefined): Map<string, string> {
  if (!json) return new Map();
  const all = z.record(z.string(), z.url({ protocol: /^https?$/ })).parse(JSON.parse(json));
  return new Map(Object.entries(all).filter(([name]) => PICTURES.includes(name)));
}

/**
 * Saves our own copy of each picture that isn't saved yet, one request each, and never asks for it again.
 * These requests count toward the same limit as every other read.
 */
export async function fetchPictures({ addresses, saved, save, store, request = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: {
  addresses: Map<string, string>;
  saved: Set<string>;
  save: (name: string, picture: Picture) => Promise<void>;
  store: Pick<GameStore, "permit" | "trouble">;
  request?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
}) {
  for (const [name, address] of addresses) {
    if (saved.has(name)) continue;
    for (;;) {
      const permit = await store.permit(READS.upkeep, READS.windowMs, READS.gapMs);
      if (permit.ok) break;
      await wait(permit.waitMs);
    }
    const response = await request(address, { headers: { accept: "image/webp,image/png", "user-agent": "Warchest" }, redirect: "error", signal: AbortSignal.timeout(20_000) });
    const type = response.headers.get("content-type")?.split(";")[0] ?? "";
    // One missing picture is fine. Being turned away or slowed down ends it for now.
    if (response.status === 404) {
      console.error(`Pictures: nothing for ${name}`);
      continue;
    }
    if (!response.ok || !TYPES.includes(type)) {
      if ([429, 503].includes(response.status)) await store.trouble((Number(response.headers.get("retry-after")) || 60) * 1_000);
      throw new Error(`${name} answered ${response.status} ${type}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error(`${name} is ${bytes.length} bytes`);
    await save(name, { type, bytes });
  }
}

/** The saved pictures, held in memory to answer quickly. */
export async function pgPictures(pool: pg.Pool) {
  const { rows } = await pool.query<{ name: string; type: string; bytes: Buffer }>("SELECT name, type, bytes FROM pictures");
  const pictures = new Map<string, Picture>(rows.map((r) => [r.name, { type: r.type, bytes: new Uint8Array(r.bytes) }]));
  const save = async (name: string, picture: Picture) => {
    await pool.query("INSERT INTO pictures (name, type, bytes) VALUES ($1, $2, $3) ON CONFLICT (name) DO UPDATE SET type = EXCLUDED.type, bytes = EXCLUDED.bytes", [name, picture.type, Buffer.from(picture.bytes)]);
    pictures.set(name, picture);
  };
  return { pictures, save };
}
