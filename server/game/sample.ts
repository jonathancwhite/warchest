import { SKILLS } from "../../shared/war/data.js";
import { GameNotFound, type GameConnector, type GameData } from "./connector.js";

const key = (n: number) => n.toString(16).padStart(16, "0");
export const SAMPLE_CLAN = key(0xc1a5);
export const samplePlayer = (n: number) => key(0xa00 + n);

/** An invented clan that answers like the source would. For the demo and tests. */
export function sampleConnector(names: string[], delayMs = 0, now: () => Date = () => new Date()): GameConnector {
  const people = names.map((name, i) => ({ id: samplePlayer(i + 1), name }));
  const asOf = () => new Date(+now() - 2 * 3_600_000).toISOString();
  return {
    async read(kind, id) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (kind === "clan") {
        if (id !== SAMPLE_CLAN) throw new GameNotFound();
        return {
          name: "Emberwake",
          techPercent: 41.3,
          server: 12,
          asOf: asOf(),
          members: people.map((p, i) => ({ ...p, role: i === 0 ? "Leader" : i < 3 ? "Captain" : "R4", power: Math.round(260e6 / (i + 1.4)) })),
        } satisfies GameData["clan"] as never;
      }
      const at = people.findIndex((p) => p.id === id);
      if (at < 0) throw new GameNotFound();
      return { name: people[at]!.name, forgeLevel: 28 - (at % 7), asOf: asOf(), skills: SKILLS.slice(6, 9).map((s, i) => ({ key: s.key, name: s.name, level: 9 - i - (at % 4) })) } satisfies GameData["player"] as never;
    },
  };
}
