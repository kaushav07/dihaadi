import { Hono } from "hono";
import { type AuthDeps, authRoutes } from "./auth/routes";
import { D1_WARN_ROWS_READ, D1_WARN_ROWS_WRITTEN, meterD1, newUsage } from "./db/meter";
import { handleError } from "./limits";

/** What the API needs from the outside world, injected so tests can fake it. */
export type Deps = AuthDeps & {
  presence: (location: string) => { ping(): Promise<string> };
  /** Development only: meter D1 rows per request, warn over these thresholds, add x-d1-rows-* headers. */
  meter?: { warnRowsRead?: number; warnRowsWritten?: number };
};

export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Env }>().basePath("/api");

  app.onError(handleError(deps.now));

  const meter = deps.meter;
  if (meter) {
    app.use("*", async (c, next) => {
      const usage = newUsage();
      c.env = { ...c.env, DB: meterD1(c.env.DB, usage) };
      await next();
      c.res.headers.set("x-d1-rows-read", String(usage.rowsRead));
      c.res.headers.set("x-d1-rows-written", String(usage.rowsWritten));
      const overRead = usage.rowsRead > (meter.warnRowsRead ?? D1_WARN_ROWS_READ);
      const overWritten = usage.rowsWritten > (meter.warnRowsWritten ?? D1_WARN_ROWS_WRITTEN);
      if (overRead || overWritten) {
        console.warn(
          `[d1] ${c.req.method} ${c.req.path} used ${usage.rowsRead} rows read, ${usage.rowsWritten} rows written in ${usage.queries} queries; keep requests small (docs/free-tier-budget.md)`,
        );
      }
    });
  }

  app.get("/health", async (c) => {
    const db = await c.env.DB.prepare("select 1 as ok").first<{ ok: number }>();
    const presence = await deps.presence("health").ping();
    return c.json({ ok: true, db: db?.ok === 1, presence: presence === "pong" });
  });

  app.route("/auth", authRoutes(deps));

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
