# Scripted Characters

The people who make a new world feel alive before real Players arrive ([ADR 0001](../../docs/adr/0001-real-players-seeded-by-scripted-characters.md)). One file per Company (`<company-id>.json`): HR, a manager, a coworker and a founder (the CEO). The schema is in `src/shared/schema/scripted.ts`; `src/shared/scripted-characters.ts` loads and validates it, and `npm test` checks every reference (Level, Role, headline, Post templates).

Each character has a `persona`: `postsPerDay` (the chance of a Post on any game day) and the Post `templates` they favour.

## Rules

- Ids are kebab-case, start with `<company-id>-<kind>-`, and never change once merged: the Player id (`scripted-<id>`) and every virtual Post id derive from them.
- Names are chosen from a mix of regions, like the real workforce. Everything else is a choice from fixed lists, the same as a real Player's profile, so a character never says anything a Player could not.
- Adding a Company: add its file here, and add one `import` for it in `src/shared/scripted-characters.ts` (a test fails if you forget).

## Honest by default

A character is a real row in `players`, plus a row in `scripted_characters` (the flag, and `retired_at`). Profiles, Posts and suggestions show a small "Scripted" badge.

## How they come alive

Nothing runs on a schedule (ADR 0001, 0005).

- **Posts** are not stored. When a feed or a profile's Posts are read, each followed or connected character's Post for a game day is worked out from a seed of character id + game date (`src/shared/scripted-posts.ts`), merged with stored Posts, and paged with the same cursor. Same inputs, same Post, for everyone. Cost: no D1 writes; one small read of `scripted_characters` per page, and none at all when the Player has no character in their feed. They cannot be reacted to (there is no row to react to).
- **Connection requests** to a character are accepted when they are sent: the row is inserted as `accepted`, so there is no pending request to answer later and no extra write.
- **Suggested people** (`GET /api/linkedout/suggestions`) lists characters you have no connection with, your own Company's first, HR before managers before coworkers before founders.

## Seeding

The seed is idempotent: it only writes rows that are missing or changed, and never touches `retired_at`.

```
npm run db:migrate:local
npm run db:seed:local                 # local D1, through `cf d1 raw --local`
npm run db:seed:scripted              # just print the SQL
```

For production, once, after the migration is applied (find the id with `npx cf d1 list` or in the dashboard):

```
npm run db:seed:scripted -- --remote <database-id>
```

That runs the same SQL with `cf d1 raw <database-id> --sql ...`. Run it again after adding or renaming characters.

## Replacing them with real Players

A character stays until real Players fill their place. When enough real Players hold that Role at that Company (the maker's call; a handful of real Players in the same Level is a good sign), retire the character:

```
cf d1 raw <database-id> --sql "UPDATE scripted_characters SET retired_at = <now in ms> WHERE character_id = '<id>'"
```

From `retired_at` on they stop posting and stop being suggested; their earlier Posts and Connections stay, so nobody's network breaks. Once nobody connects to a retired character any more, remove them from the JSON and delete their `players` row (everything else cascades). Never reuse a retired character's id.

HR characters stand in until real HR Players take over Offers (ADR 0001); the ATS decides in the meantime.
