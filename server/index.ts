import { serve } from "@hono/node-server";
import { createPool } from "./db.js";
import { pgGameStore } from "./game/gameStore.js";
import { createLookup } from "./game/lookup.js";
import { fetchPictures, pgPictures, readAddresses } from "./game/pictures.js";
import { recordsConnector } from "./game/records.js";
import { migrate } from "./migrate.js";
import { createSite } from "./site.js";

const pool = createPool();
const ran = await migrate(pool);
if (ran.length) console.log(`Applied ${ran.join(", ")}`);
// Without these two, nothing about the game's data shows on the site and nothing is read.
const { GAME_CLAN_URL, GAME_PLAYER_URL, GAME_LINEUP_URL } = process.env;
const store = pgGameStore(pool);
const lookup = GAME_CLAN_URL && GAME_PLAYER_URL ? createLookup({ store, lineups: Boolean(GAME_LINEUP_URL), connector: recordsConnector({ clan: GAME_CLAN_URL, player: GAME_PLAYER_URL, lineup: GAME_LINEUP_URL }) }) : undefined;
const stopReading = lookup?.start();
const { pictures, save } = await pgPictures(pool);
const port = Number(process.env.PORT ?? 8991);
const server = serve({ fetch: createSite(pool, { lookup, pictures }).fetch, port }, () => console.log(`Listening on ${port}`));
// Pictures that aren't saved yet come in after the site is up. A plain shape stands in until then.
async function savePictures(triesLeft = 5) {
  try {
    await fetchPictures({ addresses: readAddresses(process.env.GAME_PICTURES), saved: new Set(pictures.keys()), save, store });
  } catch (error) {
    console.error("Pictures:", error instanceof Error ? error.message : error);
    if (triesLeft > 1) setTimeout(() => void savePictures(triesLeft - 1), 10 * 60_000).unref();
  }
}
void savePictures();
const stop = () => (stopReading?.(), server.close(() => void pool.end().then(() => process.exit(0))));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
