import { serve } from "@hono/node-server";
import { createPool } from "./db.js";
import { migrate } from "./migrate.js";
import { createSite } from "./site.js";

const pool = createPool();
const ran = await migrate(pool);
if (ran.length) console.log(`Applied ${ran.join(", ")}`);
const port = Number(process.env.PORT ?? 8991);
const server = serve({ fetch: createSite(pool).fetch, port }, () => console.log(`Listening on ${port}`));
const stop = () => server.close(() => void pool.end().then(() => process.exit(0)));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
