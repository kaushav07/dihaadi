# Free-tier-only hosting on Cloudflare

The project must run without anyone paying a hosting bill. The whole game (static front end, API, database and live presence) runs on Cloudflare's free plan: Workers, D1 and SQLite-backed Durable Objects, which include WebSockets on the free plan. Free tiers that put idle servers to sleep (such as Render's) were rejected because sleeping servers drop the WebSocket connections that live presence needs, and serverless hosts without long-lived connections cannot hold them at all.

## Consequences

Nothing may need a server running around the clock. The World Clock is computed from timestamps, and anything that happened while a Player was away is worked out when they next Check-in. Exceeding a free daily limit makes calls fail until the limit resets at 00:00 UTC, so the design must stay frugal with reads and writes.

The code is licensed AGPL-3.0; original art and data are CC BY 4.0.
