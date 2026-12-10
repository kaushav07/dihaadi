import { Hono } from "hono";
import { z } from "zod";
import type { SessionDeps } from "../auth/require-player";
import { networkStore } from "./network-store";
import { ritualStore, VIEWERS_PAGE_SIZE } from "./ritual-store";

const OpenToWorkBody = z.strictObject({ openToWork: z.boolean() });
const ViewersQuery = z.object({ after: z.string().max(200).optional() });
const Cursor = z.tuple([z.number().int(), z.string()]);

function parseCursor(raw: string) {
  try {
    return Cursor.safeParse(JSON.parse(raw));
  } catch {
    return { success: false as const };
  }
}

/**
 * Endorsements, Open to Work and "Who viewed your profile". Mounted under `/api/linkedout` after
 * `requirePlayer`, so the signed-in Player is `c.get("playerId")`.
 */
export function ritualRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();

  /** Shared checks for endorse and un-endorse; null when the endorsement may proceed. */
  async function endorsable(c: { env: Env; req: { param(k: string): string }; get(k: "playerId"): string }) {
    const me = c.get("playerId");
    const target = c.req.param("id");
    if (target === me) return { error: "cannot_endorse_self", status: 400 as const };
    const network = networkStore(deps.db(c.env));
    if (!(await network.playerExists(target))) return { error: "not_found", status: 404 as const };
    if ((await network.connectionState(me, target)) !== "connected") {
      return { error: "not_connected", status: 403 as const };
    }
    return null;
  }

  // Only Connections can endorse, and only Skills the Player has in their Life.
  app.put("/players/:id/skills/:skillId/endorsement", async (c) => {
    const refused = await endorsable(c);
    if (refused) return c.json({ error: refused.error }, refused.status);
    const store = ritualStore(deps.db(c.env));
    const skillId = c.req.param("skillId");
    if (!(await store.hasSkill(c.req.param("id"), skillId))) return c.json({ error: "no_such_skill" }, 404);
    await store.endorse(c.get("playerId"), c.req.param("id"), skillId, new Date(deps.now()));
    return c.json({ endorsed: true });
  });

  // No Connection check: you can always take back an endorsement you gave.
  app.delete("/players/:id/skills/:skillId/endorsement", async (c) => {
    await ritualStore(deps.db(c.env)).unendorse(c.get("playerId"), c.req.param("id"), c.req.param("skillId"));
    return c.json({ endorsed: false });
  });

  app.put("/me/open-to-work", async (c) => {
    const body = OpenToWorkBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    await ritualStore(deps.db(c.env)).setOpenToWork(c.get("playerId"), body.data.openToWork, new Date(deps.now()));
    return c.json({ openToWork: body.data.openToWork });
  });

  app.get("/me/viewers", async (c) => {
    const query = ViewersQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "invalid_query" }, 400);
    let after: { viewedAt: number; id: string } | undefined;
    if (query.data.after !== undefined) {
      const cursor = parseCursor(query.data.after);
      if (!cursor.success) return c.json({ error: "invalid_cursor" }, 400);
      after = { viewedAt: cursor.data[0], id: cursor.data[1] };
    }
    const rows = await ritualStore(deps.db(c.env)).listViewers(c.get("playerId"), deps.now(), after);
    const items = rows.slice(0, VIEWERS_PAGE_SIZE);
    const last = items.at(-1);
    return c.json({
      items,
      nextCursor: rows.length > VIEWERS_PAGE_SIZE && last ? JSON.stringify([last.viewedAt, last.id]) : null,
    });
  });

  return app;
}
