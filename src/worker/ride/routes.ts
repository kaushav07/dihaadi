import { Hono } from "hono";
import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import {
  MAX_DRIVER,
  MAX_HAGGLES,
  type RideMode,
  RideModeSchema,
  type RideQuote,
  rangeKm,
  rideKm,
  rideQuote,
  rideSeed,
} from "../../shared/ride";
import { rideSurcharge } from "../../shared/seasons/weather";
import { arrivalTime, canonicalPlace, type Place, PlaceSchema, placeKey, streetKey } from "../../shared/travel";
import { hourOf } from "../../shared/world/hours";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";

const QuoteBody = z.object({
  to: PlaceSchema,
  mode: RideModeSchema,
  /** Which auto at the stand; Ubar has no driver to choose. */
  driver: z.number().int().min(0).max(MAX_DRIVER).default(0),
  haggles: z.number().int().min(0).max(MAX_HAGGLES).default(0),
});

const RideBody = QuoteBody.extend({
  /** The fare the Player agreed to; if it no longer matches (the night rate began), nothing is charged. */
  fare: z.number().int().min(0),
});

type QuoteError = "unknown_place" | "same_place" | "too_far";

function quoteFor(
  playerId: string,
  homeAreaId: string,
  from: Place,
  body: { to: Place; mode: RideMode; driver: number; haggles: number },
  now: number,
): RideQuote | QuoteError {
  if (streetKey(from, homeAreaId) === streetKey(body.to, homeAreaId)) return "same_place";
  const km = rideKm(ncrMap, from, body.to, homeAreaId);
  if (km === null) return "unknown_place";
  if (km > rangeKm(body.mode)) return "too_far";
  const t = realToGame(now);
  const day = `${t.year}-${t.month}-${t.day}`;
  const hour = hourOf(t);
  // Rain puts fares up, and a waterlogged street where the Player hails puts them up more.
  const street = from.kind === "home" ? `area:${homeAreaId}` : placeKey(from);
  const weather = rideSurcharge(street, t, hour);
  return rideQuote({
    seed: rideSeed(playerId, from, body.to, body.mode === "ubar" ? 0 : body.driver, day),
    km,
    hour,
    mode: body.mode,
    haggles: body.haggles,
    weather,
  });
}

/**
 * Rides by road from where the Player is: `POST /ride/quote` asks a driver (or Ubar) the fare,
 * `POST /ride` gets in, pays and starts the trip. The Worker works the fare out again and
 * charges only what it works out, so haggling cannot be faked. Rides are trips like the metro's:
 * the Player is on the road until the World Clock reaches the arrival.
 */
export function rideRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.post("/quote", async (c) => {
    const body = QuoteBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const quote = quoteFor(playerId, life.areaId, here.place, body.data, now);
    if (typeof quote === "string") return c.json({ error: quote }, 400);
    return c.json({ from: here.place, quote });
  });

  app.post("/", async (c) => {
    const body = RideBody.safeParse(await c.req.json().catch(() => null));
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
    const quote = quoteFor(playerId, life.areaId, here.place, body.data, now);
    if (typeof quote === "string") return c.json({ error: quote }, 400);
    if (quote.outcome === "refused") return c.json({ error: "driver_refused", quote }, 409);
    if (quote.fare !== body.data.fare) return c.json({ error: "fare_changed", quote }, 409);
    if (life.bankBalance < quote.fare) return c.json({ error: "insufficient_funds", fare: quote.fare }, 402);

    const trip = {
      from: here.place,
      to: canonicalPlace(body.data.to, life.areaId),
      departsAt: now,
      arrivesAt: arrivalTime(now, quote.minutes),
      fare: quote.fare,
    };
    const bankBalance = await store.startTripPaid(playerId, trip);
    if (bankBalance === null) {
      const nowHere = await store.get(playerId, now);
      if (nowHere.trip) return c.json({ error: "in_transit" }, 409);
      return c.json({ error: "insufficient_funds", fare: quote.fare }, 402);
    }
    return c.json({ place: trip.to, trip, now, quote, bankBalance }, 201);
  });

  return app;
}
