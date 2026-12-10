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

## Live presence

How Players see each other (WebSocket protocol, limits, free-tier budget) is in [docs/presence.md](docs/presence.md).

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
