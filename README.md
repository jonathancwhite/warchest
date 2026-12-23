# Warchest

Clan war planning for Forge Master. Members save what they have, leaders see it,
and Snipe planning says whether the clan can take a war day and who has to spend.

Made by fans. Not affiliated with Lessmore.

## Run it

Needs Node 22, pnpm and Postgres.

```sh
pnpm install
cp .env.example .env     # set DATABASE_URL, then: export $(grep -v '^#' .env | xargs)
pnpm dev                 # pages on http://localhost:5180, API on 8991
```

The server creates and updates its tables when it starts.

## Check it

```sh
pnpm typecheck
TEST_DATABASE_URL=postgres://... pnpm test    # empties that database; its name has to contain "test"
APP=http://localhost:8991 npx tsx test/browser/walk.ts   # the whole site in a browser, with pictures
APP=https://... npx tsx test/browser/live.ts   # a site that is online, with accounts it deletes again
```

## Where things are

| | |
|---|---|
| `shared/war/data.ts` | Every game value. **After a game update, change numbers here only.** |
| `shared/war/engine.ts` | What a stockpile is worth on a day, and who covers a snipe |
| `docs/research.md` | Where each value comes from, and what sources disagree on |
| `server/app.ts` | The API, and who may do what |
| `server/pgStore.ts`, `server/migrations` | The database |
| `client/src/pages` | The screens. shadcn/ui parts are in `client/src/components/ui` |
| `client/src/demo.tsx` | The same site with an invented clan, no server (`pnpm build:demo`) |

## Roles

| | Member | Leader | Owner |
|---|---|---|---|
| Save own resources, see the war and own orders | yes | yes | yes |
| See everyone's resources, fill in for someone, add players who aren't on the site, plan snipes, update scores and clan tech, invite, remove members | | yes | yes |
| Appoint and remove leaders, rename, hand over or delete the clan | | | yes |

All of it is checked on the server. Someone outside a clan gets "not found" for everything in it.
