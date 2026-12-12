import { Hono } from "hono";
import { z } from "zod";
import { busTrip } from "../../shared/bus";
import { realToGame } from "../../shared/clock";
import { erickshawDestinations, erickshawQuote, erickshawSeed } from "../../shared/erickshaw";
import { ncrMap } from "../../shared/map";
import { gameMoment } from "../../shared/metro-rules";
import { arrivalTime, type Place, PlaceSchema, placeKey } from "../../shared/travel";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";

const BusBody = z.object({
  route: z.string().min(1).max(8),
  to: PlaceSchema,
  /** The fare the Player was shown; if the next bus changed (AC or not), nothing is charged. */
  fare: z.number().int().min(0).optional(),
});
const ErickshawBody = z.object({ to: PlaceSchema });

/** Where the Player is, if they have a Life and are not on a trip. */
async function standing(db: Db, playerId: string, now: number) {
  const life = await lifeStore(db).get(playerId);
  if (!life) return { error: "no_life", status: 404 } as const;
  const here = await locationStore(db).get(playerId, now);
  if (here.trip) return { error: "in_transit", status: 409 } as const;
  return { life, place: here.place };
}

/** Pays and starts a road trip; the answer the client turns into a ride. */
async function go(db: Db, playerId: string, from: Place, to: Place, now: number, minutes: number, fare: number) {
  const trip = { from, to, departsAt: now, arrivesAt: arrivalTime(now, minutes), fare };
  const bankBalance = await locationStore(db).startTripPaid(playerId, trip);
  return { trip, bankBalance };
}

/**
 * Public transport by road: `POST /transit/bus` buys a conductor's ticket on the next bus of a
 * route and rides it (the wait is part of the trip), `POST /transit/erickshaw` takes a seat in
 * a shared e-rickshaw from a station exit (it leaves once full). The Worker works out the fare
 * and the time again and charges only that, in one atomic step (`startTripPaid`).
 */
export function transitRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.post("/bus", async (c) => {
    const body = BusBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const at = await standing(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    const bus = busTrip(ncrMap, body.data.route, at.place, body.data.to, gameMoment(now).minuteOfDay, at.life.areaId);
    if (typeof bus === "string") return c.json({ error: bus }, bus === "no_bus" ? 409 : 400);
    if (body.data.fare !== undefined && body.data.fare !== bus.fare) return c.json({ error: "fare_changed", bus }, 409);
    if (at.life.bankBalance < bus.fare) return c.json({ error: "insufficient_funds", fare: bus.fare }, 402);
    const { trip, bankBalance } = await go(
      db,
      playerId,
      at.place,
      body.data.to,
      now,
      bus.waitMinutes + bus.rideMinutes,
      bus.fare,
    );
    if (bankBalance === null) return c.json({ error: "insufficient_funds", fare: bus.fare }, 402);
    return c.json({ place: trip.to, trip, now, bus, bankBalance }, 201);
  });

  app.post("/erickshaw", async (c) => {
    const body = ErickshawBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const at = await standing(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    if (at.place.kind !== "station") return c.json({ error: "not_at_station" }, 400);
    const dest = erickshawDestinations(ncrMap, at.place, at.life.areaId).find(
      (d) => placeKey(d.place) === placeKey(body.data.to),
    );
    if (!dest) return c.json({ error: "too_far" }, 400);
    const t = realToGame(now);
    const quote = erickshawQuote({
      seed: erickshawSeed(playerId, at.place, `${t.year}-${t.month}-${t.day}`, t.hour),
      km: dest.km,
      minuteOfDay: gameMoment(now).minuteOfDay,
    });
    if (at.life.bankBalance < quote.fare) return c.json({ error: "insufficient_funds", fare: quote.fare }, 402);
    const { trip, bankBalance } = await go(
      db,
      playerId,
      at.place,
      body.data.to,
      now,
      quote.waitMinutes + quote.rideMinutes,
      quote.fare,
    );
    if (bankBalance === null) return c.json({ error: "insufficient_funds", fare: quote.fare }, 402);
    return c.json({ place: trip.to, trip, now, quote, bankBalance }, 201);
  });

  return app;
}
