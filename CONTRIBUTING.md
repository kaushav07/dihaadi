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
