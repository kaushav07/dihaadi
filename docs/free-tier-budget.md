# Free-tier budget

Dihaadi must never cost money ([ADR 0005](adr/0005-free-tier-only-hosting.md)). Everything runs on Cloudflare's free plan with no card on file. This page lists the limits that matter, splits them into a budget per Player, and gives rules for staying inside it.

## Limits (Workers Free plan)

All daily limits reset at **00:00 UTC (05:30 IST)**. When one is used up, calls of that kind fail until then; nothing is billed.

| Resource                   | Free limit                                                                                 | Source                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Worker requests            | 100,000 / day; beyond that Cloudflare returns Error 1027                                   | https://developers.cloudflare.com/workers/platform/limits/#daily-requests                |
| Worker CPU time            | 10 ms per invocation                                                                       | https://developers.cloudflare.com/workers/platform/pricing/#workers                      |
| Static asset requests      | Free and unlimited (they do not invoke the Worker, unless `run_worker_first` matches them) | https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#billing |
| D1 rows read               | 5,000,000 / day                                                                            | https://developers.cloudflare.com/d1/platform/pricing/                                   |
| D1 rows written            | 100,000 / day                                                                              | https://developers.cloudflare.com/d1/platform/pricing/                                   |
| D1 storage                 | 500 MB per database, 5 GB per account                                                      | https://developers.cloudflare.com/d1/platform/limits/                                    |
| D1 queries per invocation  | 50 (a `batch()` counts as one)                                                             | https://developers.cloudflare.com/d1/platform/limits/                                    |
| Durable Object requests    | 100,000 / day (HTTP, RPC calls, alarms; incoming WebSocket messages count 1 per 20)        | https://developers.cloudflare.com/durable-objects/platform/pricing/                      |
| Durable Object duration    | 13,000 GB-s / day (128 MB each, so about 101,000 object-seconds)                           | https://developers.cloudflare.com/durable-objects/platform/pricing/                      |
| Durable Object SQLite rows | 5,000,000 read / 100,000 written per day (same pool rules as D1)                           | https://developers.cloudflare.com/durable-objects/platform/pricing/                      |
| Durable Object storage     | 5 GB per account (SQLite-backed objects only)                                              | https://developers.cloudflare.com/durable-objects/platform/limits/                       |

Notes that shape the design:

- An index adds one written row per indexed write, but usually saves far more reads.
- A row is one row however wide it is, and a full-table scan counts every row it scans.
- Key-value calls on a Durable Object (`get`, `put`, `list`) are billed as rows too.
- A Durable Object with an open WebSocket stays billed for duration unless it uses the WebSocket Hibernation API.
- D1's errors when a limit is hit read "Your account has exceeded D1's free tier daily row read/write limit" (https://developers.cloudflare.com/d1/observability/debug-d1/#error-list).

## Budget per Player per day

The tightest limit decides. Target **500 daily active Players** (N = 500), keeping 20% of every limit as headroom for spikes and cron-free maintenance.

| Resource                | Usable (80%) | Per Player per day | What that means                                                                                      |
| ----------------------- | ------------ | ------------------ | ---------------------------------------------------------------------------------------------------- |
| Worker requests         | 80,000       | 160                | About one API call every 9 minutes over 24 hours, or a 20-minute session at 8 calls/minute           |
| D1 rows written         | 80,000       | 160                | The scarcest budget: a Check-in, a Job result and a purchase must each stay in single digits of rows |
| D1 rows read            | 4,000,000    | 8,000              | 50 rows per request on average: every query needs an index                                           |
| Durable Object requests | 80,000       | 160                | Presence updates are WebSocket messages (20 messages = 1 request), so about 3,200 messages           |
| Durable Object duration | 10,400 GB-s  | 20.8 GB-s          | About 160 object-seconds per Player; hibernation makes idle time free                                |

Rows written is the limit that binds first. If the game needs more writes per Player, the answer is fewer Players per day, not a paid plan; batch and compute instead (below). Revisit N once real usage shows up in the dashboard.

## Rules for contributors

1. **Compute from timestamps.** Store when something started and work out the rest when a Player next Checks in. Never write "tick" rows while a Player is away, and never run a timer that touches the database.
2. **Batch writes.** Send related statements in one `db.batch([...])` (one query against the 50-per-invocation limit, and one round trip). Write once at the end of an action, not after every step.
3. **Write only what changed.** Update changed columns, skip no-op updates, and keep append-only logs short. Remember each index costs one more written row.
4. **Read through indexes.** Every `where`/`order by` column needs an index; a full scan of a table is a read per row. Select only the columns you need and always `limit`.
5. **Avoid polling.** The client fetches on events (Check-in, opening a panel), not on a timer. Anything live goes over the Presence WebSocket.
6. **Cache static data.** Map, Companies, Roles and Skills are bundled JSON (`data/`), so they ship as static assets, which are free and unlimited. Do not store or query them in D1. Give API responses that rarely change a `Cache-Control` header.
7. **Prefer hibernating WebSockets.** Use the Durable Object WebSocket Hibernation API (`ctx.acceptWebSocket`), not `ws.accept()`, so idle connections cost no duration. Keep Presence state in memory or attachments, not in storage writes, and throttle position updates on the client.
8. **Keep every request small.** One API call should read tens of rows and write a handful. In development the meter (below) warns when one request goes over.
9. **Handle running out.** Never retry in a loop on a limit error. The API answers 503 `world_resting` and the client shows the resting screen until 00:00 UTC.

## Worked example: Work Items

Work Items (`src/shared/work/`) follow rule 1 to the letter. They are generated from the Player, Job and game day, so arrival costs nothing and a missed deadline is just an arrived item with no completion row. Listing the inbox reads one Job row, one Life row and a few completion rows by item id. Completing writes one `work_completions` row, one Life update (Skills) and at most a few Achievement rows. The monthly done/missed summary is computed on demand from at most a month of completion rows (one index range), so no summary rows are stored; Appraisals can reuse `monthSummary`.

## LinkedOut feed

- **Reaction counts are counted, not stored.** A counter on `posts` would add a second written row to every react, change and unreact; a Post page counts its reactions with one grouped read (a row per reaction). Writes are the scarcest budget and reads have 50x the room.
- **A feed page reads bounded rows.** It takes the Player, at most 25 newest Connections and 25 Follows (capped to stay under D1's 100 bound parameters), then reads their Posts from the last 7 days through `posts_author_created`. Posts are capped at 10 per Player per day, so a page reads at most 51 authors x 70 posts in the worst case and far fewer in practice; hydrating a page adds three reads of at most 20 posts' worth.
- **A Post is 2 written rows** (row plus index); a reaction is 1; the daily limit check reads at most 10 rows.

## Tooling

- **D1 usage meter** (`src/worker/db/meter.ts`). In development, `createApp` wraps the D1 binding, sums `meta.rows_read` and `meta.rows_written` per request, adds `x-d1-rows-read` and `x-d1-rows-written` response headers, and logs a `[d1]` warning when a request goes over `D1_WARN_ROWS_READ` (1,000) or `D1_WARN_ROWS_WRITTEN` (10). Drizzle's D1 driver discards `meta`, which is why the binding itself is wrapped. Drizzle reads typed selects with `raw()`, which returns no meta, so the meter repeats those SELECTs once to count them (development only). Production never wraps the binding, so it pays nothing.
- **`world_resting`** (`src/worker/limits.ts`, `src/client/api.ts`). Errors that say a free limit was hit become HTTP 503 `{ "error": "world_resting", "resetsAt": "<next 00:00 UTC>" }`. The client's `apiFetch` detects that, and also Cloudflare's own 429 Error 1027 page (which replaces the Worker when the request limit is hit, so the Worker cannot answer itself), and shows a full-screen "The world is resting" notice with a countdown and the time in IST. Use `apiFetch` instead of `fetch` for every API call.
