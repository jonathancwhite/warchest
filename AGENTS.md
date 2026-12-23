# Warchest: agent notes

- Read `README.md` first. Stack: Hono + React (Vite) + Postgres via `pg`, plain SQL migrations, Better Auth for sign-in.
- Game values live only in `shared/war/data.ts`. When one changes, update `docs/research.md` with the source and date, and the tests.
- Who may do what is decided in `server/app.ts`, never only in the page. New clan routes go on the `clan` router, which already hides the clan from outsiders. Add each to the access tests in `test/api.test.ts`.
- New migrations are new numbered files in `server/migrations`; never edit an applied one.
- `server/store.ts` has two versions, Postgres and memory. Change both; the tests run on both.
- UI is Tailwind v4 + shadcn/ui (new-york). Colors: `primary` is for actions, `ours` and `theirs` only for the two clans.
- No text may overflow on a phone. `test/browser/walk.ts` checks every page for it.
- Before a PR: `pnpm typecheck`, `pnpm test` with `TEST_DATABASE_URL`, `pnpm build`.
