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

/** Weapons that reach far. In a lineup a weapon is its age and its place in that age. */
const RANGED = new Set(
  "0_1 0_5 1_4 2_0 2_1 3_0 3_5 3_6 4_0 4_4 5_1 5_4 6_3 6_4 7_0 7_1 7_4 8_0 8_1 9_4 9_5 10_2 10_5 11_4 12_0".split(" ").map((id) => id.replace("_", "_Weapon_")),
);
const bonus = z.number().min(-1).max(100).catch(0).default(0);
const bonuses = z.object({
  AttackSpeed: bonus, CriticalChance: bonus, CriticalMulti: bonus, DoubleDamageChance: bonus, BlockChance: bonus, LifeSteal: bonus,
  HealthRegen: bonus, NthAttackDamageMulti: bonus, AttackRange: bonus, MoveSpeed: bonus,
});
const amount = z.number().min(0);
/** Key, name, power, weapon, damage, health, bonuses, and more we don't use. */
const fighter = z.tuple([text, text, amount, z.string().nullable(), amount, amount, bonuses], z.unknown());
const lineup = z
  .object({
    name: text, server: z.number().int().min(1).max(MAX_SERVER).nullable().catch(null), n: z.number().int().min(0).max(200),
    war: z.tuple([z.number().min(0).max(1_000), z.number().min(0).max(1_000)]).nullable().catch(null), war_at: time,
    members: z.array(z.unknown()).max(200), others: z.array(amount).max(200).catch([]), at: time,
  })
  .transform((c): GameData["lineup"] => {
    const fighters: GameData["lineup"]["fighters"] = [];
    const others = [...c.others];
    for (const item of c.members) {
      const { data } = fighter.safeParse(item);
      if (data) {
        const [, name, power, weapon, damage, health, b] = data;
        fighters.push({
          name, power, damage, health, ranged: weapon !== null && RANGED.has(weapon),
          attackSpeed: b.AttackSpeed, critChance: b.CriticalChance, critDamage: b.CriticalMulti, doubleChance: b.DoubleDamageChance, blockChance: b.BlockChance,
          lifesteal: b.LifeSteal, regen: b.HealthRegen, fifthAttack: b.NthAttackDamageMulti, range: b.AttackRange, moveSpeed: b.MoveSpeed,
        });
      } else if (Array.isArray(item) && typeof item[2] === "number" && item[2] >= 0) others.push(item[2]);
    }
    return { name: c.name, server: c.server, members: c.n, fighters, others, war: c.war && { damage: c.war[0], health: c.war[1] }, techAsOf: c.war_at, asOf: c.at };
  });
const SHAPES = { clan, player, lineup };

/** Reads saved records, one file each. The addresses hold {key} where the record's key goes, and stay out of this repository. */
export function recordsConnector(addresses: Record<"clan" | "player", string> & { lineup?: string }, request: typeof fetch = fetch): GameConnector {
  return {
    async read(kind, id, signal) {
      const address = addresses[kind];
      if (!address) throw new GameUnreadable(`No address for a ${kind}`);
      const response = await request(address.replace("{key}", encodeURIComponent(id)), {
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
      const parsed = SHAPES[kind].safeParse(body);
      if (!parsed.success) throw new GameUnreadable(`The source sent a ${kind} we can't read: ${parsed.error.issues[0]?.path.join(".")}`);
      return parsed.data as GameData[typeof kind];
    },
  };
}
