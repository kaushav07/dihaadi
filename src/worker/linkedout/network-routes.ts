import { Hono } from "hono";
import { z } from "zod";
import type { SessionDeps } from "../auth/require-player";
import { NETWORK_PAGE_SIZE, type NetworkCursor, type NetworkItem, networkStore } from "./network-store";

const ListQuery = z.object({ after: z.string().max(200).optional() });
const Cursor = z.tuple([z.number().int(), z.string()]);

function parseCursor(raw: string): NetworkCursor | null {
  try {
    const parsed = Cursor.safeParse(JSON.parse(raw));
    return parsed.success ? { createdAt: parsed.data[0], key: parsed.data[1] } : null;
  } catch {
    return null;
  }
}

function page(rows: NetworkItem[]) {
  const items = rows.slice(0, NETWORK_PAGE_SIZE);
  const last = items.at(-1);
  const nextCursor = rows.length > NETWORK_PAGE_SIZE && last ? JSON.stringify([last.createdAt, last.key]) : null;
  return { items: items.map(({ key: _key, ...item }) => item), nextCursor };
}

/**
 * Connections and follows. Mounted under `/api/linkedout` after `requirePlayer`, so the
 * signed-in Player is `c.get("playerId")`.
 *
 * Connect and follow are independent: accepting a request does not create follows (it would
 * cost extra written rows, and a Player can still follow or unfollow a connection on purpose).
 */
export function networkRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();

  async function list(
    c: { req: { query(): Record<string, string | undefined> }; env: Env; get(k: "playerId"): string },
    run: (store: ReturnType<typeof networkStore>, me: string, after?: NetworkCursor) => Promise<NetworkItem[]>,
  ) {
    const query = ListQuery.safeParse(c.req.query());
    if (!query.success) return { error: "invalid_query" as const };
    let after: NetworkCursor | undefined;
    if (query.data.after !== undefined) {
      const cursor = parseCursor(query.data.after);
      if (!cursor) return { error: "invalid_cursor" as const };
      after = cursor;
    }
    return { body: page(await run(networkStore(deps.db(c.env)), c.get("playerId"), after)) };
  }

  app.get("/connections", async (c) => {
    const r = await list(c, (s, me, after) => s.listConnections(me, after));
    return r.error ? c.json({ error: r.error }, 400) : c.json(r.body);
  });
  app.get("/requests/incoming", async (c) => {
    const r = await list(c, (s, me, after) => s.listIncoming(me, after));
    return r.error ? c.json({ error: r.error }, 400) : c.json(r.body);
  });
  app.get("/requests/outgoing", async (c) => {
    const r = await list(c, (s, me, after) => s.listOutgoing(me, after));
    return r.error ? c.json({ error: r.error }, 400) : c.json(r.body);
  });

  app.post("/connections/:id", async (c) => {
    const me = c.get("playerId");
    const other = c.req.param("id");
    if (other === me) return c.json({ error: "cannot_connect_self" }, 400);
    const store = networkStore(deps.db(c.env));
    if (!(await store.playerExists(other))) return c.json({ error: "not_found" }, 404);
    const result = await store.send(me, other, new Date(deps.now()));
    if (result === "sent") return c.json({ state: "pending_out" }, 201);
    if (result === "accepted") return c.json({ state: "connected" }, 201);
    if (result === "too_many_pending") return c.json({ error: result }, 429);
    return c.json({ error: result }, 409);
  });

  app.post("/connections/:id/accept", async (c) => {
    const ok = await networkStore(deps.db(c.env)).accept(c.get("playerId"), c.req.param("id"), new Date(deps.now()));
    return ok ? c.json({ state: "connected" }) : c.json({ error: "no_such_request" }, 404);
  });

  app.post("/connections/:id/decline", async (c) => {
    const ok = await networkStore(deps.db(c.env)).decline(c.get("playerId"), c.req.param("id"));
    return ok ? c.json({ state: "none" }) : c.json({ error: "no_such_request" }, 404);
  });

  app.delete("/connections/:id/request", async (c) => {
    const ok = await networkStore(deps.db(c.env)).withdraw(c.get("playerId"), c.req.param("id"));
    return ok ? c.json({ state: "none" }) : c.json({ error: "no_such_request" }, 404);
  });

  app.delete("/connections/:id", async (c) => {
    const ok = await networkStore(deps.db(c.env)).remove(c.get("playerId"), c.req.param("id"));
    return ok ? c.json({ state: "none" }) : c.json({ error: "not_connected" }, 404);
  });

  app.post("/follows/:id", async (c) => {
    const me = c.get("playerId");
    const other = c.req.param("id");
    if (other === me) return c.json({ error: "cannot_follow_self" }, 400);
    const store = networkStore(deps.db(c.env));
    if (!(await store.playerExists(other))) return c.json({ error: "not_found" }, 404);
    await store.follow(me, other, new Date(deps.now()));
    return c.json({ following: true });
  });

  app.delete("/follows/:id", async (c) => {
    await networkStore(deps.db(c.env)).unfollow(c.get("playerId"), c.req.param("id"));
    return c.json({ following: false });
  });

  return app;
}
