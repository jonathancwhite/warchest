import { serve } from "@hono/node-server";
import { createPool } from "./db.js";
import { pgGameStore } from "./game/gameStore.js";
import { createLookup } from "./game/lookup.js";
import { recordsConnector } from "./game/records.js";
import { migrate } from "./migrate.js";
import { createSite } from "./site.js";

const pool = createPool();
const ran = await migrate(pool);
if (ran.length) console.log(`Applied ${ran.join(", ")}`);
// Without these two, nothing about the game's data shows on the site and nothing is read.
const { GAME_CLAN_URL, GAME_PLAYER_URL } = process.env;
const lookup = GAME_CLAN_URL && GAME_PLAYER_URL ? createLookup({ store: pgGameStore(pool), connector: recordsConnector({ clan: GAME_CLAN_URL, player: GAME_PLAYER_URL }) }) : undefined;
const stopReading = lookup?.start();
const port = Number(process.env.PORT ?? 8991);
const server = serve({ fetch: createSite(pool, { lookup }).fetch, port }, () => console.log(`Listening on ${port}`));
const stop = () => (stopReading?.(), server.close(() => void pool.end().then(() => process.exit(0))));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
