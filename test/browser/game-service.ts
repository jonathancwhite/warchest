/** Stands in for the source, with an invented clan in the shape its records have. For the browser walk: npx tsx test/browser/game-service.ts */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { GameNotFound, type GameData, type GameKind } from "../../server/game/connector.js";
import { sampleConnector } from "../../server/game/sample.js";

const game = sampleConnector(["Brannock", "Tamsin", "Rook", "Quill", "Orrin"], 300);
const asRecord = (kind: GameKind, data: GameData[GameKind]) => {
  if (kind === "clan") {
    const c = data as GameData["clan"];
    return { name: c.name, server: c.server, tech: c.techPercent! / 100, fetched_at: c.asOf, list: c.members.map((m) => [m.id, m.name, m.role, m.power, 3, 1]) };
  }
  if (kind === "lineup") {
    const l = data as GameData["lineup"];
    return {
      name: l.name, server: l.server, n: l.members, war: l.war && [l.war.damage, l.war.health], war_at: l.techAsOf, at: l.asOf, others: l.others,
      members: l.fighters.map((f, i) => [String(i), f.name, f.power, f.ranged ? "9_Weapon_4" : "9_Weapon_3", f.damage, f.health, {
        AttackSpeed: f.attackSpeed, CriticalChance: f.critChance, CriticalMulti: f.critDamage, DoubleDamageChance: f.doubleChance, LifeSteal: f.lifesteal,
        NthAttackDamageMulti: f.fifthAttack, AttackRange: f.range, MoveSpeed: f.moveSpeed,
      }, 1, []]),
    };
  }
  const p = data as GameData["player"];
  return { name: p.name, forge_level: p.forgeLevel! - 1, fetched_at: p.asOf, skills: p.skills.map((s) => ({ skill: s.key === "arrowRain" ? "RainOfArrows" : s.name.replaceAll(" ", ""), level: s.level - 1 })) };
};
const SQUARE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
createServer((request, response) => {
  // Pictures: from PICTURES_DIR when it's set, and a flat square otherwise.
  if (request.url!.startsWith("/picture/")) return void response.writeHead(200, { "content-type": "image/png" }).end(process.env.PICTURES_DIR ? readFileSync(`${process.env.PICTURES_DIR}/${request.url!.slice(9)}.png`) : SQUARE);
  const [, kind, id] = request.url!.split("/") as [string, GameKind, string];
  const answer = (status: number, body: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  game.read(kind, id, AbortSignal.timeout(5_000)).then((data) => answer(200, asRecord(kind, data)), (error) => answer(error instanceof GameNotFound ? 404 : 500, {}));
}).listen(8992, "127.0.0.1");
