import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, realToGame } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import { arrivalTime, PlaceSchema, placeKey } from "../../shared/travel";
import {
  CHALLANS,
  cityOf,
  DRIVE_RANGE_KM,
  driveChallans,
  driveKm,
  driveMinutes,
  driveSeed,
  fillUp,
  fuelFor,
  fuelNeeded,
  HELMET_PRICE,
  listingsFor,
  listingsLeft,
  listingWeek,
  MODELS,
  ParkingSchema,
  parkingFee,
  type ResaleQuote,
  resaleQuote,
  tankMilli,
  VALIDITY_DAYS,
} from "../../shared/vehicle";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { vehicleStore } from "./store";

const BuyBody = z.object({ listingId: z.string().min(1).max(40) });
/** Either a full tank or so many rupees' worth. */
const FuelBody = z.union([
  z.object({ full: z.literal(true) }),
  z.object({ rupees: z.number().int().min(10).max(5000) }),
]);
const DriveBody = z.object({ to: PlaceSchema, parking: ParkingSchema });
/** The value the Player was quoted, so a changed price is never taken silently. */
const SellBody = z.object({ value: z.number().int().min(0).max(10_000_000) });

/** The resale quote for what `vehicleStore.get` returned, or null with no vehicle. */
function quoteFor(state: Awaited<ReturnType<ReturnType<typeof vehicleStore>["get"]>>, now: number): ResaleQuote | null {
  if (!state.vehicle) return null;
  const unpaid = state.challans.filter((c) => c.paidAt === null);
  // Every challan since purchase counts against the record; unpaid ones are cleared from the sale.
  const record = [
    ...unpaid,
    ...Array.from({ length: Math.max(0, state.challanCount - unpaid.length) }, () => ({ amount: 0, paidAt: 0 })),
  ];
  return resaleQuote({
    model: state.vehicle.model,
    paid: state.paid,
    boughtAt: state.vehicle.boughtAt,
    now,
    challans: record,
  });
}

/** The vehicle state as the API returns it: no internal counts, plus the resale quote. */
function view(state: Awaited<ReturnType<ReturnType<typeof vehicleStore>["get"]>>, now: number) {
  return { vehicle: state.vehicle, challans: state.challans, resale: quoteFor(state, now) };
}

const DAY = 24 * 60;
const gameDay = (now: number) => {
  const t = realToGame(now);
  return { day: `${t.year}-${t.month}-${t.day}`, hour: t.hour, t };
};

/**
 * The Player's own vehicle: `GET /vehicle` (the vehicle, challans and this week's OldX
 * listings), buying one, filling up at real NCR prices, PUC and insurance renewals, a helmet,
 * paying challans, and `POST /vehicle/drive`, which burns fuel, pays the parking and may
 * file challans. The Worker works every price out again and charges only that.
 */
export function vehicleRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const state = await vehicleStore(db).get(playerId);
    const here = await locationStore(db).get(playerId, now);
    const week = listingWeek(realToGame(now));
    const v = state.vehicle;
    const owned = v ? { model: v.model, year: v.year, boughtWeek: listingWeek(realToGame(v.boughtAt)) } : null;
    return c.json({
      ...view(state, now),
      listings: listingsLeft(listingsFor(week), week, owned),
      cityId: cityOf(ncrMap, here.place, life.areaId),
      now,
    });
  });

  app.post("/buy", async (c) => {
    const body = BuyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const listing = listingsFor(listingWeek(realToGame(now))).find((l) => l.id === body.data.listingId);
    if (!listing) return c.json({ error: "sold" }, 404);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    if (life.bankBalance < listing.price) return c.json({ error: "insufficient_funds", price: listing.price }, 402);
    const bankBalance = await vehicleStore(db).buy(playerId, listing.price, {
      model: listing.model,
      year: listing.year,
      fuel: listing.fuel,
      pucUntil: addGameMinutes(now, listing.pucDays * DAY),
      insuredUntil: addGameMinutes(now, listing.insuranceDays * DAY),
      boughtAt: now,
    });
    if (bankBalance === null) {
      const { vehicle } = await vehicleStore(db).get(playerId);
      return vehicle ? c.json({ error: "has_vehicle" }, 409) : c.json({ error: "insufficient_funds" }, 402);
    }
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price: listing.price, bankBalance }, 201);
  });

  app.post("/fuel", async (c) => {
    const body = FuelBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const { vehicle } = await vehicleStore(db).get(playerId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    const cityId = cityOf(ncrMap, here.place, life.areaId);
    const { milli, rupees } =
      "full" in body.data
        ? fillUp(vehicle.model, vehicle.fuel, cityId)
        : {
            milli: fuelFor(vehicle.model, vehicle.fuel, cityId, body.data.rupees),
            rupees: body.data.rupees,
          };
    if (milli <= 0) return c.json({ error: "tank_full" }, 409);
    const bankBalance = await vehicleStore(db).fuel(playerId, milli, rupees, tankMilli(vehicle.model));
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: rupees }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), milli, rupees, cityId, bankBalance }, 201);
  });

  for (const paper of ["puc", "insurance"] as const) {
    app.post(`/${paper}`, async (c) => {
      const playerId = c.get("playerId");
      const db = deps.db(c.env);
      const now = deps.now();
      const { vehicle } = await vehicleStore(db).get(playerId);
      if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
      const spec = MODELS[vehicle.model];
      const price = paper === "puc" ? spec.puc : spec.insurance;
      // Insurance renewed early adds on to what is left; a PUC is a fresh test, valid from today.
      const from = paper === "puc" ? now : Math.max(now, vehicle.insuredUntil);
      const until = addGameMinutes(from, VALIDITY_DAYS[paper] * DAY);
      const bankBalance = await vehicleStore(db).papers(playerId, paper, price, until);
      if (bankBalance === null) return c.json({ error: "insufficient_funds", price }, 402);
      return c.json({ ...view(await vehicleStore(db).get(playerId), now), price, bankBalance }, 201);
    });
  }

  app.post("/helmet", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const { vehicle } = await vehicleStore(db).get(playerId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (MODELS[vehicle.model].kind !== "two-wheeler") return c.json({ error: "not_two_wheeler" }, 400);
    if (vehicle.helmet) return c.json({ error: "has_helmet" }, 409);
    const bankBalance = await vehicleStore(db).helmet(playerId, HELMET_PRICE);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: HELMET_PRICE }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price: HELMET_PRICE, bankBalance }, 201);
  });

  app.post("/challans/:id/pay", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const state = await vehicleStore(db).get(playerId);
    const challan = state.challans.find((x) => x.id === c.req.param("id"));
    if (!challan) return c.json({ error: "no_challan" }, 404);
    if (challan.paidAt !== null) return c.json({ error: "paid" }, 409);
    const bankBalance = await vehicleStore(db).payChallan(playerId, challan.id, challan.amount, now);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: challan.amount }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price: challan.amount, bankBalance }, 201);
  });

  app.post("/sell", async (c) => {
    const body = SellBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const state = await vehicleStore(db).get(playerId);
    const quote = quoteFor(state, now);
    if (!state.vehicle || !quote) return c.json({ error: "no_vehicle" }, 409);
    if (quote.value !== body.data.value) return c.json({ error: "price_changed", resale: quote }, 409);
    if (quote.net < 0) return c.json({ error: "challans_exceed", resale: quote }, 409);
    const name = MODELS[state.vehicle.model].name;
    const note =
      quote.challansDue > 0 ? `Sold ${name} on OldX (less ₹${quote.challansDue} challans)` : `Sold ${name} on OldX`;
    const bankBalance = await vehicleStore(db).sell(playerId, { ...quote, now, note });
    if (bankBalance === null) return c.json({ error: "price_changed" }, 409);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), sold: quote, bankBalance }, 201);
  });

  app.post("/drive", async (c) => {
    const body = DriveBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const { vehicle } = await vehicleStore(db).get(playerId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    const { to, parking } = body.data;
    if (placeKey(to) === placeKey(here.place)) return c.json({ error: "same_place" }, 400);
    const km = driveKm(ncrMap, here.place, to, life.areaId);
    if (km === null) return c.json({ error: "unknown_place" }, 400);
    if (km > DRIVE_RANGE_KM) return c.json({ error: "too_far" }, 400);
    const fuel = fuelNeeded(vehicle.model, km);
    if (vehicle.fuel < fuel) return c.json({ error: "low_fuel", need: fuel, have: vehicle.fuel }, 409);
    const fee = parkingFee(vehicle.model, parking);
    if (life.bankBalance < fee) return c.json({ error: "insufficient_funds", price: fee }, 402);
    const { day, hour } = gameDay(now);
    const offences = driveChallans({
      seed: driveSeed(playerId, here.place, to, day, hour),
      model: vehicle.model,
      helmet: vehicle.helmet,
      pucValid: vehicle.pucUntil > now,
      insured: vehicle.insuredUntil > now,
      parking,
    });
    const fines = offences.map((offence) => ({ offence, amount: CHALLANS[offence].amount }));
    const minutes = driveMinutes(vehicle.model, km);
    const trip = { from: here.place, to, departsAt: now, arrivesAt: arrivalTime(now, minutes), fare: fee };
    const bankBalance = await vehicleStore(db).drive(playerId, trip, fuel, fines);
    if (bankBalance === null) return c.json({ error: "in_transit" }, 409);
    return c.json(
      { place: to, trip, now, km, minutes, fuelUsed: fuel, parking: fee, challans: fines, bankBalance },
      201,
    );
  });

  return app;
}
