# Warchest

Clan war planning for Forge Master. Members save what they have, leaders see it,
and Snipe planning says whether the clan can take a war day and who has to spend.

Made by fans. Not affiliated with Lessmore. Pictures from the game belong to Lessmore and aren't in this repository.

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
| `shared/shot` | Reads numbers off screenshots of the game, on the member's own device. `test/shots/make.ts` draws the pictures it is tested on |
| `client/src/lib/guides.ts` | The step by step guide on each page: what it says, and what it points at |
| `docs/clan-battle.md` | How the clan battle prediction works, and what is guessed in it |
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

## Screenshots

Members can fill in the form from pictures of the main screen, the Skills and Pets tabs, the Mounts window and a pet's Upgrade window.
The pictures are read in the browser and never sent. Every number shows for checking first, and is marked when
the letters weren't clear, two looks at the picture disagree, or a skill's price doesn't fit its level.
Mounts are counted by the color of their tile, without the equipped one, but only when the whole list is in the picture.
If the list may go on past its edge, no mounts are filled in and the member types them.
Pets are counted from the numbers on the tier buttons of the Upgrade window, which have to add up to the "Selected" number above them.
A tier the picture has no number for is left empty, never set to 0. Eggs and tech are typed by hand.
**Keep real screenshots out of this repository:** they show the game's art and other players' names.
The letters it compares with come from the font Baloo 2 (SIL Open Font License 1.1).
