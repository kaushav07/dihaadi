import type { Context } from "hono";
import { Hono } from "hono";
import { type Identity, locationIdSchema } from "../shared/presence/protocol";
import { type AuthDeps, authRoutes } from "./auth/routes";
import { checkInRoutes } from "./check-in/routes";
import { cinemaRoutes } from "./cinema/routes";
import { collectionRoutes } from "./collections/routes";
import { D1_WARN_ROWS_READ, D1_WARN_ROWS_WRITTEN, meterD1, newUsage } from "./db/meter";
import { economyRoutes } from "./economy/routes";
import { foodRoutes } from "./food/routes";
import { friendRoutes } from "./friends/routes";
import { gigRoutes } from "./gigs/routes";
import { jobsRoutes } from "./jobs/routes";
import { learningRoutes } from "./learning/routes";
import { lifeRoutes } from "./life/routes";
import { handleError } from "./limits";
import { linkedoutRoutes } from "./linkedout/routes";
import { locationRoutes } from "./location/routes";
import { metroRoutes } from "./metro/routes";
import { officeRoutes } from "./office/routes";
import { passportRoutes } from "./passport/routes";
import { payRoutes } from "./pay/routes";
import { questRoutes } from "./quests/routes";
import { rideRoutes } from "./ride/routes";
import { shopRoutes } from "./shop/routes";
import { storyRoutes } from "./story/routes";
import { transitRoutes } from "./transit/routes";
import { tutorialRoutes } from "./tutorial/routes";
import { vehicleRoutes } from "./vehicle/routes";
import { workRoutes } from "./work/routes";

/** The part of a Presence Durable Object stub the API uses. */
export type PresenceStub = {
  ping(): Promise<string>;
  fetch(request: Request): Promise<Response>;
};

/** What the API needs from the outside world, injected so tests can fake it. */
export type Deps = AuthDeps & {
  presence: (location: string) => PresenceStub;
  /** Who is making this request, or null when nobody is signed in. */
  identify: (c: Context<{ Bindings: Env }>) => Promise<Identity | null>;
  /** Development only: meter D1 rows per request, warn over these thresholds, add x-d1-rows-* headers. */
  /** A uniform [0,1) roll for hidden chance; defaults to crypto. Tests inject one. */
  random?: () => number;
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
      try {
        c.res.headers.set("x-d1-rows-read", String(usage.rowsRead));
        c.res.headers.set("x-d1-rows-written", String(usage.rowsWritten));
      } catch {
        // WebSocket upgrade responses have immutable headers.
      }
      const overRead = usage.rowsRead > (meter.warnRowsRead ?? D1_WARN_ROWS_READ);
      const overWritten = usage.rowsWritten > (meter.warnRowsWritten ?? D1_WARN_ROWS_WRITTEN);
      if (overRead || overWritten) {
        console.warn(
          `[d1] ${c.req.method} ${c.req.path} used ${usage.rowsRead} rows read, ${usage.rowsWritten} rows written in ${usage.queries} queries; keep requests small (docs/free-tier-budget.md)`,
        );
      }
    });
  }

  // The presence ping costs a Durable Object request (free tier): ask at most once a minute per isolate.
  let presenceSeen: { ok: boolean; at: number } | null = null;
  app.get("/health", async (c) => {
    const db = await c.env.DB.prepare("select 1 as ok").first<{ ok: number }>();
    const now = Date.now();
    if (!presenceSeen || now - presenceSeen.at > 60_000)
      presenceSeen = { ok: (await deps.presence("health").ping()) === "pong", at: now };
    return c.json({ ok: true, db: db?.ok === 1, presence: presenceSeen.ok });
  });

  app.route("/auth", authRoutes(deps));
  app.route("/life", lifeRoutes(deps));
  app.route("/", locationRoutes(deps));
  app.route("/linkedout", linkedoutRoutes(deps));
  app.route("/jobs", jobsRoutes(deps));
  app.route("/check-in", checkInRoutes(deps));
  app.route("/pay", payRoutes(deps));
  app.route("/ride", rideRoutes(deps));
  app.route("/transit", transitRoutes(deps));
  app.route("/vehicle", vehicleRoutes(deps));
  app.route("/food", foodRoutes(deps));
  app.route("/metro", metroRoutes(deps));
  app.route("/shop", shopRoutes(deps));
  app.route("/learning", learningRoutes(deps));
  app.route("/cinema", cinemaRoutes(deps));
  app.route("/gigs", gigRoutes(deps));
  app.route("/quests", questRoutes(deps));
  app.route("/friends", friendRoutes(deps));
  app.route("/story", storyRoutes(deps));
  app.route("/collections", collectionRoutes(deps));
  app.route("/work", workRoutes(deps));
  app.route("/economy", economyRoutes(deps));
  app.route("/office", officeRoutes(deps));
  app.route("/passport", passportRoutes(deps));
  app.route("/tutorial", tutorialRoutes(deps));

  // Live Players at a location (office or metro station) over a WebSocket.
  app.get("/presence/:locationId", async (c) => {
    const location = locationIdSchema.safeParse(c.req.param("locationId"));
    if (!location.success) return c.json({ error: "bad_location" }, 400);
    if (c.req.header("Upgrade") !== "websocket") {
      return c.json({ error: "expected_websocket" }, 426);
    }
    const who = await deps.identify(c);
    if (!who) return c.json({ error: "unauthorized" }, 401);

    // Hand the validated identity to the Durable Object, never the raw request query.
    const url = new URL(c.req.url);
    url.search = new URLSearchParams({ playerId: who.playerId, name: who.name }).toString();
    return deps.presence(location.data).fetch(new Request(url, c.req.raw));
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
