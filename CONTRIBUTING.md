# Contributing to Dihaadi

Read [CONTEXT.md](CONTEXT.md) first: use its words (Player, Life, Job, Work Item…) in code, data and UI.

## Layout

| Folder        | What goes there                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `src/client`  | The game (Phaser scenes in `scenes/`) and menus/panels (Preact in `ui/`)                            |
| `src/worker`  | The API (Hono), Durable Objects, and the database (`db/`)                                           |
| `src/shared`  | Rules both client and server must agree on (World Clock, pay), plus data schemas                    |
| `data/`       | Game content as JSON (map, Companies, Roles, Skills). Contributors edit these without touching code |
| `migrations/` | D1 SQL migrations                                                                                   |

## Game data

Each kind of content has a folder in `data/` and a zod schema in `src/shared/schema/`. A test in `src/shared/schema/` loads every file in the folder and validates it, so CI catches broken data.

## Running locally

```sh
cp .dev.vars.example .dev.vars   # local secrets; DEV_LOGIN=1 enables the Dev login button
npm run db:migrate:local         # create the local D1 tables
npm run dev
```

Without OAuth apps, use **Dev login** (`POST /api/auth/dev-login`) to sign in as a test Player. To try real Google or GitHub sign-in, follow [docs/setup-oauth.md](docs/setup-oauth.md).

## Database

Tables are defined with Drizzle in `src/worker/db/schema/`, one file per feature (`auth.ts` for Players, accounts and sessions), each re-exported from `schema/index.ts`. To change the database:

1. Edit or add a schema file (and export it from `schema/index.ts`).
2. `npm run db:generate` — drizzle-kit writes a new numbered SQL file to `migrations/`. Commit it; never edit a migration that has been merged.
3. `npm run db:migrate:local` — applies unapplied migrations to your local D1 (`cf d1 migrations apply <database-id> --local`).

Tests run queries against an in-memory SQLite database with every migration applied (`src/worker/db/test-db.ts`), so a new table is ready to test as soon as its migration exists.

## Checks

```sh
npm run lint        # Biome (npm run format to auto-fix)
npm run typecheck
npm test
npm run build
```

CI runs all four on every pull request; it must be green before merging.

## Commits and pull requests

- Small commits, one logical change each, with a plain imperative message ("Add metro line data").
- Branch per issue: `feat/<issue>-<short-name>`. PR description says `Closes #<issue>`.
- Merge with **Create a merge commit**, never squash.
