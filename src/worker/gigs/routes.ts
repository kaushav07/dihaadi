import { Hono } from "hono";
import { z } from "zod";
import { rosterSeed } from "../../shared/attendance";
import { addGameMinutes, realToGame } from "../../shared/clock";
import {
  countOrder,
  DAILY_TARGET,
  nextStars,
  ordersToday,
  STARS_START,
  starvedOfOrders,
} from "../../shared/gig-rating";
import {
  type ActiveGig,
  averageRating,
  GIG_APPS,
  type GigApp,
  GigAppSchema,
  type GigOffer,
  type GigStats,
  isRainyDay,
  makeOffer,
  settleGig,
} from "../../shared/gigs";
import { gameDateKey } from "../../shared/jobs/game-time";
import { rideMinutes } from "../../shared/ride";
import { arrivalTime, type Place, placeKey } from "../../shared/travel";
import { isWithinWorkingHours } from "../../shared/work/schedule";
import { hourOf } from "../../shared/world/hours";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import type { GigPartnerRow } from "../db/schema";
import { jobsStore } from "../jobs/store";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { gigStore } from "./store";

const OnlineBody = z.object({ app: GigAppSchema });
const AcceptBody = z.object({ offerId: z.string().min(1).max(120) });

function statsOf(row: GigPartnerRow | null, now: number): GigStats {
  const app = row?.onlineApp ? GigAppSchema.safeParse(row.onlineApp) : null;
  return {
    completed: row?.completed ?? 0,
    earned: row?.earned ?? 0,
    rating: averageRating(row?.ratingSum ?? 0, row?.ratingCount ?? 0),
    ratings: row?.ratingCount ?? 0,
    stars: row?.stars ?? STARS_START,
    today:
      app?.success && row?.dayKey
        ? ordersToday(app.data, { day: row.dayKey, orders: row.dayOrders }, gameDateKey(now))
        : 0,
    target: app?.success ? DAILY_TARGET[app.data] : null,
  };
}

/** Whether the Player's office shift is on right now: gigs are a side hustle, never during it. */
async function onShift(db: Db, playerId: string, now: number): Promise<boolean> {
  const job = await jobsStore(db).currentJob(playerId);
  return job ? isWithinWorkingHours(job.workSchedule, now, rosterSeed(playerId)) : false;
}

function offerFor(
  playerId: string,
  app: GigApp,
  from: Place,
  homeAreaId: string,
  count: number,
  now: number,
  stars: number = STARS_START,
) {
  // A low rating and the algorithm sends the order to someone else.
  if (starvedOfOrders(stars, `${playerId}:${app}:${count}`)) return null;
  const t = realToGame(now);
  return makeOffer({
    seed: `${playerId}:${app}:${count}`,
    app,
    from,
    homeAreaId,
    hour: hourOf(t),
    rainy: isRainyDay(t),
  });
}

/**
 * Gig work for parody partner apps (Zwiggy Partner, Zeptoh Rider, Rapidoo, Ubar Driver).
 * Go online for an offer, accept it, be at the pickup's street to pick up, be at the drop's
 * street to deliver; ride gigs drive the passenger there as a trip. The Worker checks where
 * the Player is at every step and pays per gig (distance, surge and tip) atomically.
 */
export function gigRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const [row, shift] = await Promise.all([gigStore(db).get(playerId), onShift(db, playerId, now)]);
    return c.json({
      online: row?.onlineApp ?? null,
      offer: row?.offer ?? null,
      gig: row?.gig ?? null,
      stats: statsOf(row, now),
      onShift: shift,
      rainy: isRainyDay(realToGame(now)),
      now,
    });
  });

  app.post("/online", async (c) => {
    const body = OnlineBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    if (await onShift(db, playerId, now)) return c.json({ error: "on_shift" }, 409);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    const store = gigStore(db);
    const row = await store.get(playerId);
    if (row?.gig) return c.json({ error: "gig_in_progress", gig: row.gig }, 409);
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const count = (row?.offers ?? 0) + 1;
    const offer = offerFor(playerId, body.data.app, here.place, life.areaId, count, now, row?.stars);
    await store.goOnline(playerId, body.data.app, offer, count);
    return c.json({ online: body.data.app, offer, stats: statsOf(row, now), now });
  });

  app.post("/offline", async (c) => {
    const playerId = c.get("playerId");
    const store = gigStore(deps.db(c.env));
    const row = await store.get(playerId);
    if (row?.gig) return c.json({ error: "gig_in_progress" }, 409);
    await store.goOffline(playerId);
    return c.json({ online: null });
  });

  /** Says no to the offer on screen; the app finds another (and notes the low acceptance rate). */
  app.post("/skip", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const store = gigStore(db);
    const row = await store.get(playerId);
    const online = row?.onlineApp ? GigAppSchema.safeParse(row.onlineApp) : null;
    if (!row || !online?.success) return c.json({ error: "offline" }, 409);
    if (row.gig) return c.json({ error: "gig_in_progress" }, 409);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const count = row.offers + 1;
    const offer = offerFor(playerId, online.data, here.place, life.areaId, count, now, row.stars);
    await store.goOnline(playerId, online.data, offer, count);
    return c.json({ online: online.data, offer, now });
  });

  app.post("/accept", async (c) => {
    const body = AcceptBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const store = gigStore(deps.db(c.env));
    const row = await store.get(playerId);
    if (row?.gig) return c.json({ error: "gig_in_progress" }, 409);
    const offer: GigOffer | null | undefined = row?.offer;
    if (!offer || offer.id !== body.data.offerId) return c.json({ error: "offer_gone" }, 409);
    const now = deps.now();
    const gig: ActiveGig = {
      ...offer,
      status: "to_pickup",
      acceptedAt: now,
      deadlineAt: addGameMinutes(now, offer.minutes),
    };
    if (!(await store.accept(playerId, gig))) return c.json({ error: "offer_gone" }, 409);
    return c.json({ gig, now });
  });

  app.post("/pickup", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const store = gigStore(db);
    const gig = (await store.get(playerId))?.gig;
    if (gig?.status !== "to_pickup") return c.json({ error: "no_pickup" }, 409);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    if (placeKey(here.place) !== placeKey(gig.pickup))
      return c.json({ error: "not_at_pickup", pickup: gig.pickup }, 409);
    if (!(await store.pickedUp(playerId, gig.id))) return c.json({ error: "no_pickup" }, 409);
    return c.json({ gig: { ...gig, status: "to_drop" }, now });
  });

  /** Ride gigs: drive the passenger to the drop, a trip on the World Clock (no fare: they pay at the end). */
  app.post("/drive", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const gig = (await gigStore(db).get(playerId))?.gig;
    if (gig?.status !== "to_drop" || GIG_APPS[gig.app].kind !== "ride") return c.json({ error: "no_ride" }, 409);
    const now = deps.now();
    const location = locationStore(db);
    const here = await location.get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    if (placeKey(here.place) === placeKey(gig.drop)) return c.json({ error: "already_there" }, 409);
    const trip = {
      from: here.place,
      to: gig.drop,
      departsAt: now,
      arrivesAt: arrivalTime(now, rideMinutes(gig.km, "auto")),
      fare: 0,
    };
    const started = await location.startTripPaid(playerId, trip);
    if (started === null) return c.json({ error: "in_transit" }, 409);
    return c.json({ place: trip.to, trip, now }, 201);
  });

  app.post("/deliver", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const store = gigStore(db);
    const row = await store.get(playerId);
    const gig = row?.gig;
    if (!row || !gig || gig.status !== "to_drop") return c.json({ error: "nothing_to_deliver" }, 409);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    if (placeKey(here.place) !== placeKey(gig.drop)) return c.json({ error: "not_at_drop", drop: gig.drop }, 409);

    const settled = settleGig(gig, now);
    const stars = nextStars(row.stars, settled.rating);
    const day = countOrder(gig.app, row.dayKey ? { day: row.dayKey, orders: row.dayOrders } : null, gameDateKey(now));
    const pay = { ...settled, bonus: day.bonus, total: settled.total + day.bonus };
    const online = row.onlineApp ? GigAppSchema.safeParse(row.onlineApp) : null;
    const count = row.offers + 1;
    const offer =
      online?.success && !(await onShift(db, playerId, now))
        ? offerFor(playerId, online.data, here.place, life.areaId, count, now, stars)
        : null;
    const bankBalance = await store.deliverPaid(playerId, gig.id, pay, {
      offer,
      offers: count,
      stars,
      dayKey: day.count.day,
      dayOrders: day.count.orders,
    });
    if (bankBalance === null) return c.json({ error: "nothing_to_deliver" }, 409);
    const after = await store.get(playerId);
    return c.json({ gig, pay, bankBalance, offer, stats: statsOf(after, now), now });
  });

  return app;
}
