import { Hono } from "hono";
import { z } from "zod";
import { collegeTiers, degrees } from "../../shared/backgrounds";
import { START_OVER_PHRASE, startLife } from "../../shared/life";
import { ncrMap } from "../../shared/map";
import { MapId } from "../../shared/schema/map";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { lifeStore } from "./store";

const CreateLifeBody = z.object({
  degreeId: MapId,
  collegeTierId: MapId,
  cityId: MapId,
  areaId: MapId,
});

const DeleteLifeBody = z.object({ confirm: z.literal(START_OVER_PHRASE) });

/** The signed-in Player's Life: read it, create it once, erase it to start over. */
export function lifeRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const life = await lifeStore(deps.db(c.env)).get(c.get("playerId"));
    return life ? c.json(life) : c.json({ error: "no_life" }, 404);
  });

  app.post("/", async (c) => {
    const body = CreateLifeBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const degree = degrees.find((d) => d.id === body.data.degreeId);
    const collegeTier = collegeTiers.find((t) => t.id === body.data.collegeTierId);
    const area = ncrMap.areas.find((a) => a.id === body.data.areaId && a.cityId === body.data.cityId);
    if (!degree || !collegeTier) return c.json({ error: "unknown_background" }, 400);
    if (!area) return c.json({ error: "unknown_area" }, 400);

    const store = lifeStore(deps.db(c.env));
    const playerId = c.get("playerId");
    const created = await store.create(playerId, startLife({ degree, collegeTier }, area, new Date(deps.now())));
    if (!created) return c.json({ error: "life_exists" }, 409);
    return c.json(await store.get(playerId), 201);
  });

  app.delete("/", async (c) => {
    const body = DeleteLifeBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "confirmation_required" }, 400);
    await lifeStore(deps.db(c.env)).delete(c.get("playerId"));
    return c.body(null, 204);
  });

  return app;
}
