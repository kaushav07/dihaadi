import { Hono } from "hono";
import { z } from "zod";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { arrivalTime, canonicalPlace, PlaceSchema, planTrip, streetKey } from "../../shared/travel";
import { walkBetween } from "../../shared/walks";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { metroStore } from "../metro/store";
import { locationStore } from "./store";

/** `walk`: on foot through a street exit to the place next door (shared/walks.ts), free. */
const TravelBody = z.object({ to: PlaceSchema, mode: z.enum(["metro", "walk"]).optional() });

const network = metroNetwork(ncrMap);

/**
 * Where the signed-in Player is (`GET /location`) and travel on foot (`POST /travel`): to and from
 * a station, or with `mode: "walk"` through a street exit to the place next door.
 * Both need a Life. Mounted at the API root, so auth is per route, not `use("*")`.
 */
export function locationRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  const auth = requirePlayer(deps);

  app.get("/location", auth, async (c) => {
    const playerId = c.get("playerId");
    const life = await lifeStore(deps.db(c.env)).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    return c.json(await locationStore(deps.db(c.env)).get(playerId, deps.now()));
  });

  app.post("/travel", auth, async (c) => {
    const body = TravelBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);

    const store = locationStore(db);
    const now = deps.now();
    const here = await store.get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    // Past the fare gates
    // Past the fare gates the only ways out are a train or the exit gates.
    if ((await metroStore(db).get(playerId)).inside) return c.json({ error: "inside_metro" }, 409);

    const to = canonicalPlace(body.data.to, life.areaId);
    if (body.data.mode === "walk") {
      const from = streetKey(here.place, life.areaId);
      const target = streetKey(to, life.areaId);
      if (from === target) return c.json({ error: "same_place" }, 400);
      const walk = walkBetween(from, target);
      if (!walk) return c.json({ error: "not_next_door" }, 400);
      const trip = { from: here.place, to, departsAt: now, arrivesAt: arrivalTime(now, walk.minutes), fare: 0 };
      const bankBalance = await store.startTripPaid(playerId, trip);
      if (bankBalance === null) return c.json({ error: "in_transit" }, 409);
      return c.json({ place: to, trip, now, minutes: walk.minutes, metres: walk.metres, bankBalance }, 201);
    }

    const plan = planTrip(ncrMap, network, life.areaId, here.place, to);
    if (typeof plan === "string") return c.json({ error: plan }, 400);
    // Riding the metro goes through a station's counter, gates and platform (/api/metro);
    // this route only walks: to a nearby station, or out of one to the place it serves.
    if (plan.route.hops > 0) return c.json({ error: "take_the_metro", fare: plan.fare }, 400);
    if (life.bankBalance < plan.fare) return c.json({ error: "insufficient_funds", fare: plan.fare }, 402);

    const trip = {
      from: here.place,
      to,
      departsAt: now,
      arrivesAt: arrivalTime(now, plan.minutes),
      fare: plan.fare,
    };
    // One atomic batch: pay and start the trip, or neither (see startTripPaid).
    const bankBalance = await store.startTripPaid(playerId, trip);
    if (bankBalance === null) {
      // Lost a race. Work out why: another trip got in first, or the money went.
      const nowHere = await store.get(playerId, now);
      if (nowHere.trip) return c.json({ error: "in_transit" }, 409);
      return c.json({ error: "insufficient_funds", fare: plan.fare }, 402);
    }
    return c.json({ place: trip.to, trip, now, route: plan.route, minutes: plan.minutes, bankBalance }, 201);
  });

  return app;
}
