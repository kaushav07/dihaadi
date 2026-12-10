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

## Live presence

How Players see each other (WebSocket protocol, limits, free-tier budget) is in [docs/presence.md](docs/presence.md).

## Free-tier budget

Every request counts against Cloudflare's free daily limits. Read [docs/free-tier-budget.md](docs/free-tier-budget.md) before adding queries or writes; in `npm run dev` the `x-d1-rows-read` / `x-d1-rows-written` response headers show what a request cost.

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

## Adding a Company

1. Create `data/companies/<id>.json`; the file name must match the `id` (kebab-case). Copy an existing file as a starting point.
2. Make it a clear parody: a made-up `name` with the real employer in `parodyOf`, never the real trademark.
3. Set `officeHubId` to an id from the NCR Map hubs.
4. Give every Level from `intern` to `ceo` (the nine ids in `src/shared/schema/companies.ts`) a title in the Company's own flavour and a CTC band in INR per year. Bands must not go down as Levels go up.
5. Fill in the Work Schedule (week-offs, shifts, breaks, WFH days), Leave Balance, Notice Period days and variable pay %. Try to make it feel different from the existing Companies.
6. Run `npm test`. `src/shared/schema/companies.test.ts` checks the file against the schema.

Roles and Skills work the same way in `data/roles/` and `data/skills/`: a Role's Skills and every Work Item's Skills must exist in `data/skills/`.

Backgrounds live in `data/backgrounds/`: `degrees.json` (starting Skill levels by Skill id, bank balance in whole rupees) and `college-tiers.json` (bonus levels and rupees on top). Every Skill id must exist in `data/skills/`.
