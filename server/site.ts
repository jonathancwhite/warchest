import { readFile } from "node:fs/promises";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import type pg from "pg";
import { createApp } from "./app.js";
import { createAuth, hasDiscord } from "./auth.js";
import type { Lookup } from "./game/lookup.js";
import type { Picture } from "./game/pictures.js";
import { canSendMail } from "./mail.js";
import { pgStore } from "./pgStore.js";

/** The whole site: sign-in, the API and the built pages. */
export function createSite(pool: pg.Pool, { clientDir = "dist/client", lookup, pictures }: { clientDir?: string; lookup?: Lookup; pictures?: ReadonlyMap<string, Picture> } = {}) {
  const auth = createAuth(pool);
  const site = new Hono();
  site.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
      // Invite links shouldn't leak to other sites.
      referrerPolicy: "same-origin",
    }),
  );
  // Compared with the address people open: behind the host's proxy the request itself arrives as http.
  site.use("/api/*", csrf({ origin: process.env.APP_URL ?? "http://localhost:5180" }));
  site.get("/api/options", (c) => c.json({ discord: hasDiscord(), passwordReset: canSendMail() }));
  site.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  site.route(
    "/",
    createApp({
      store: pgStore(pool),
      lookup,
      pictures,
      getUser: async (request) => {
        const session = await auth.api.getSession({ headers: request.headers });
        return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
      },
    }),
  );
  site.use("/assets/*", async (c, next) => {
    await next();
    if (c.res.ok) c.header("cache-control", "public, max-age=31536000, immutable");
  });
  site.use("*", serveStatic({ root: clientDir }));
  // Any other address is a page of the app.
  site.get("*", async (c) => c.html(await readFile(`${clientDir}/index.html`, "utf8")));
  return site;
}
