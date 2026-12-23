import { z } from "zod";
import { MAX_SERVER } from "../../shared/api.js";
import { SKILLS, type SkillKey } from "../../shared/war/data.js";
import { GameBusy, GameNotFound, GameUnreadable, type GameConnector, type GameData, type GameKind } from "./connector.js";

const HOUR = 3_600_000;
const text = z.string().trim().min(1).max(60);
const time = z.iso.datetime({ offset: true }).transform((t) => new Date(t).toISOString()).nullable().catch(null);

/** Members come as rows: key, name, role, power, and more we don't use. Rows without a key or a name are players who hide. */
const row = z.tuple([text, text, text.nullable().catch(null), z.number().min(0).nullable().catch(null)], z.unknown());
const clan = z
  .object({ name: text, tech: z.number().min(0).max(1).nullable().catch(null), server: z.number().int().min(1).max(MAX_SERVER).nullable().catch(null), fetched_at: time, list: z.array(z.unknown()).max(200) })
  .transform(
    (c): GameData["clan"] => ({
      name: c.name,
      techPercent: c.tech === null ? null : Math.round(c.tech * 1_000) / 10,
      server: c.server,
      asOf: c.fetched_at,
      members: c.list.flatMap((item) => {
        const { data } = row.safeParse(item);
        return data ? [{ id: data[0], name: data[1], role: data[2], power: data[3] }] : [];
      }),
    }),
  );

const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
/** Skills whose name inside the game isn't the one players see. */
const INSIDE: Record<string, SkillKey> = { rainofarrows: "arrowRain", risingblades: "fallingBlades", deathstar: "deathLaser" };
const keyOf = (name: string) => INSIDE[plain(name)] ?? SKILLS.find((s) => plain(s.name) === plain(name))?.key ?? null;
const spaced = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
/** Levels count from 0 in the records and from 1 on screen. */
const level = z.number().int().min(0).max(500).transform((n) => n + 1);
const player = z
  .object({ name: text, forge_level: level.nullable().catch(null), fetched_at: time, skills: z.array(z.object({ skill: text, level })).max(27).catch([]) })
  .transform(
    (p): GameData["player"] => ({
      name: p.name,
      forgeLevel: p.forge_level,
      asOf: p.fetched_at,
      skills: p.skills.map((s) => {
        const key = keyOf(s.skill);
        return { key, name: SKILLS.find((x) => x.key === key)?.name ?? spaced(s.skill), level: s.level };
      }),
    }),
  );

/** Reads saved records, one file each. The addresses hold {key} where the record's key goes, and stay out of this repository. */
export function recordsConnector(addresses: Record<GameKind, string>, request: typeof fetch = fetch): GameConnector {
  return {
    async read(kind, id, signal) {
      const response = await request(addresses[kind].replace("{key}", encodeURIComponent(id)), {
        headers: { accept: "application/json", "user-agent": "Warchest" },
        signal,
        redirect: "error",
      });
      const { status } = response;
      if (status === 404 || status === 410) throw new GameNotFound();
      if (status === 429 || status === 503) throw new GameBusy(Number(response.headers.get("retry-after") ?? 0) * 1_000 || undefined);
      // Being turned away is an answer. We stay away for hours and leave it to a person.
      if ([401, 403, 451].includes(status) || (response.ok && !response.headers.get("content-type")?.includes("json"))) throw new GameBusy(6 * HOUR, `The source turned us away (${status})`);
      if (!response.ok) throw new Error(`The source answered ${status}`);
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "hidden" in body && body.hidden) throw new GameNotFound();
      const parsed = (kind === "clan" ? clan : player).safeParse(body);
      if (!parsed.success) throw new GameUnreadable(`The source sent a ${kind} we can't read: ${parsed.error.issues[0]?.path.join(".")}`);
      return parsed.data as GameData[typeof kind];
    },
  };
}
