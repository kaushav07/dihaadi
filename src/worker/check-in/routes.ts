import { Hono } from "hono";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { checkIn } from "./catch-up";

/**
 * `POST /api/check-in`: the client calls it when the game opens. It records today's Check-in
 * and works out everything that happened since the last one; there is no cron (ADR 0005).
 */
export function checkInRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.post("/", async (c) => {
    const summary = await checkIn(deps.db(c.env), c.get("playerId"), deps.now());
    return summary ? c.json(summary) : c.json({ error: "no_life" }, 404);
  });

  return app;
}
