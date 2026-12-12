import { Hono } from "hono";
import { z } from "zod";
import { badgeById, badgeClaimId, badgeViews, DISHES } from "../../shared/social/collections";
import { placeKey } from "../../shared/travel";
import { zonesAt } from "../../shared/world/zones";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { collectionStore, type Stamp } from "./store";

const StampBody = z.object({ zone: z.string().min(1).max(80).nullable().optional() });

/**
 * Collections. `GET /collections` is the "Dilli ka Khana" checklist and every badge with progress;
 * `POST /collections/stamp` records where the Player is (and the Zone they walked into, if it has a
 * gate on their street); `POST /collections/badges/:id/claim` pays a finished badge, once.
 * Dishes are stamped by the shop when the Player eats at the right counter.
 */
export function collectionRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const store = collectionStore(deps.db(c.env));
    const playerId = c.get("playerId");
    const [stamps, claims] = await Promise.all([store.stamps(playerId), store.claims(playerId)]);
    return c.json({
      dishes: DISHES.map((d) => ({ ...d, eaten: stamps.dishes.has(d.id) })),
      badges: badgeViews(stamps).map((b) => ({ ...b, claimed: claims.has(badgeClaimId(b.id)) })),
      stations: [...stamps.places].filter((p) => p.startsWith("station:")).length,
    });
  });

  app.post("/stamp", async (c) => {
    const body = StampBody.safeParse((await c.req.json().catch(() => ({}))) ?? {});
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    // Still on the road: nothing to stamp yet. Not an error, so the client can simply try again
    // once it arrives (it says when) without a 409 in the console.
    if (here.trip) return c.json({ stamped: [], arrivesAt: here.trip.arrivesAt, now });
    const street = here.place.kind === "home" ? { kind: "area" as const, id: life.areaId } : here.place;
    const stamps: Stamp[] = [
      { kind: "place", id: here.place.kind === "home" ? `area:${life.areaId}` : placeKey(here.place) },
    ];
    const zone = body.data.zone;
    if (zone) {
      if (!zonesAt(street).some((z) => z.id === zone)) return c.json({ error: "not_here" }, 409);
      stamps.push({ kind: "zone", id: zone });
    }
    const fresh = await collectionStore(db).stamp(playerId, stamps, now);
    return c.json({ stamped: fresh });
  });

  app.post("/badges/:id/claim", async (c) => {
    const badge = badgeById(c.req.param("id"));
    if (!badge) return c.json({ error: "unknown_badge" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const store = collectionStore(db);
    if (badge.have(await store.stamps(playerId)) < badge.need) return c.json({ error: "not_yet" }, 409);
    const bankBalance = await store.claimPaid(playerId, badgeClaimId(badge.id), badge.reward, deps.now());
    if (bankBalance === null) return c.json({ error: "already_claimed" }, 409);
    return c.json({ badge: badge.id, title: badge.title, reward: badge.reward, bankBalance });
  });

  return app;
}
