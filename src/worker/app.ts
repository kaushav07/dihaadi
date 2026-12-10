import type { Context } from "hono";
import { Hono } from "hono";
import { type Identity, identitySchema, locationIdSchema } from "../shared/presence/protocol";

/** The part of a Presence Durable Object stub the API uses. */
export type PresenceStub = {
  ping(): Promise<string>;
  fetch(request: Request): Promise<Response>;
};

/** What the API needs from the outside world, injected so tests can fake it. */
export type Deps = {
  presence: (location: string) => PresenceStub;
  /** Who is making this request, or null when nobody is signed in. */
  identify: (c: Context) => Identity | null;
};

/**
 * TODO(#4): temporary. Trusts `playerId` and `name` from the query string so presence
 * can be built before sign-in exists. Replace with the session cookie once #4 lands.
 */
export function identifyFromQuery(c: Context): Identity | null {
  const result = identitySchema.safeParse({
    playerId: c.req.query("playerId"),
    name: c.req.query("name"),
  });
  return result.success ? result.data : null;
}

export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Env }>().basePath("/api");

  app.get("/health", async (c) => {
    const db = await c.env.DB.prepare("select 1 as ok").first<{ ok: number }>();
    const presence = await deps.presence("health").ping();
    return c.json({ ok: true, db: db?.ok === 1, presence: presence === "pong" });
  });

  // Live Players at a location (office or metro station) over a WebSocket.
  app.get("/presence/:locationId", async (c) => {
    const location = locationIdSchema.safeParse(c.req.param("locationId"));
    if (!location.success) return c.json({ error: "bad_location" }, 400);
    if (c.req.header("Upgrade") !== "websocket") {
      return c.json({ error: "expected_websocket" }, 426);
    }
    const who = deps.identify(c);
    if (!who) return c.json({ error: "unauthorized" }, 401);

    // Hand the validated identity to the Durable Object, never the raw request query.
    const url = new URL(c.req.url);
    url.search = new URLSearchParams({ playerId: who.playerId, name: who.name }).toString();
    return deps.presence(location.data).fetch(new Request(url, c.req.raw));
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
