import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, realToGame } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import { arrivalTime, canonicalPlace, PlaceSchema, placeKey } from "../../shared/travel";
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
  impoundDue,
  licenceFee,
  licenceTest,
  listingsFor,
  listingsLeft,
  listingWeek,
  MAX_VEHICLES,
  MODELS,
  ParkingSchema,
  parkingFee,
  passesLicence,
  type ResaleQuote,
  rcTransferFee,
  resaleQuote,
  tankMilli,
  VALIDITY_DAYS,
  type VehicleState,
} from "../../shared/vehicle";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { type VehicleRecord, vehicleStore } from "./store";

/** Which of the Player's vehicles; left out, the first one (most Players have just one). */
const VehicleId = z.string().min(1).max(80).optional();
const BuyBody = z.object({ listingId: z.string().min(1).max(40) });
/** Either a full tank or so many rupees' worth. */
const FuelBody = z.union([
  z.object({ vehicleId: VehicleId, full: z.literal(true) }),
  z.object({ vehicleId: VehicleId, rupees: z.number().int().min(10).max(5000) }),
]);
const PickBody = z.object({ vehicleId: VehicleId });
const DriveBody = z.object({ vehicleId: VehicleId, to: PlaceSchema, parking: ParkingSchema });
/** The value the Player was quoted, so a changed price is never taken silently. */
const SellBody = z.object({ vehicleId: VehicleId, value: z.number().int().min(0).max(10_000_000) });
const KindSchema = z.enum(["two-wheeler", "car"]);
const LicenceBody = z.object({ kind: KindSchema, answers: z.record(z.string().max(40), z.number().int()) });

/** The resale quote for one of the Player's vehicles. */
function quoteFor(state: VehicleRecord, vehicle: VehicleState, now: number): ResaleQuote {
  const unpaid = state.challans.filter((c) => c.paidAt === null);
  const count = state.challanCounts[vehicle.id] ?? 0;
  // Every challan since purchase counts against the record; unpaid ones are cleared from the sale.
  const record = [
    ...unpaid,
    ...Array.from({ length: Math.max(0, count - unpaid.length) }, () => ({ amount: 0, paidAt: 0 })),
  ];
  return resaleQuote({
    model: vehicle.model,
    paid: state.paid[vehicle.id] ?? 0,
    boughtAt: vehicle.boughtAt,
    now,
    challans: record,
  });
}

/** The vehicle state as the API returns it: no internal counts, plus resale quotes and pound fees by vehicle id. */
function view(state: VehicleRecord, now: number) {
  return {
    vehicles: state.vehicles,
    challans: state.challans,
    licences: state.licences,
    resale: Object.fromEntries(state.vehicles.map((v) => [v.id, quoteFor(state, v, now)])),
    impound: Object.fromEntries(
      state.vehicles.flatMap((v) => (v.impoundedAt === null ? [] : [[v.id, impoundDue(v.model, v.impoundedAt, now)]])),
    ),
  };
}

/** The vehicle a request names (or the first), from what the store read. */
function pick(state: VehicleRecord, id: string | undefined): VehicleState | undefined {
  return id === undefined ? state.vehicles[0] : state.vehicles.find((v) => v.id === id);
}

const DAY = 24 * 60;
const gameDay = (now: number) => {
  const t = realToGame(now);
  return { day: `${t.year}-${t.month}-${t.day}`, hour: t.hour, t };
};

/**
 * The Player's own vehicles: `GET /vehicle` (the vehicles, challans, licences and this week's
 * OldX listings), buying one (up to {@link MAX_VEHICLES}), filling up at real NCR prices, PUC
 * and insurance renewals, a helmet, paying challans, the RC transfer, the licence test, getting
 * a towed vehicle out of the pound, and `POST /vehicle/drive`, which burns fuel, pays the parking
 * and may file challans (or call the towing crane). The Worker works every price out again and
 * charges only that.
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
    const owned = state.vehicles.map((v) => ({
      model: v.model,
      year: v.year,
      boughtWeek: listingWeek(realToGame(v.boughtAt)),
    }));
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
    const bankBalance = await vehicleStore(db).buy(
      playerId,
      listing.price,
      {
        // One ad, one vehicle: buying the same listing twice finds this id taken.
        id: `${playerId}:${listing.id}`,
        model: listing.model,
        year: listing.year,
        fuel: listing.fuel,
        pucUntil: addGameMinutes(now, listing.pucDays * DAY),
        insuredUntil: addGameMinutes(now, listing.insuranceDays * DAY),
        boughtAt: now,
        rcTransferred: listing.rcTransferred,
      },
      MAX_VEHICLES,
    );
    if (bankBalance === null) {
      const { vehicles } = await vehicleStore(db).get(playerId);
      if (vehicles.some((v) => v.id === `${playerId}:${listing.id}`)) return c.json({ error: "already_bought" }, 409);
      return vehicles.length >= MAX_VEHICLES
        ? c.json({ error: "garage_full", max: MAX_VEHICLES }, 409)
        : c.json({ error: "insufficient_funds" }, 402);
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
    const vehicle = pick(await vehicleStore(db).get(playerId), body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (vehicle.impoundedAt !== null) return c.json({ error: "impounded" }, 409);
    const cityId = cityOf(ncrMap, here.place, life.areaId);
    const { milli, rupees } =
      "full" in body.data
        ? fillUp(vehicle.model, vehicle.fuel, cityId)
        : {
            milli: fuelFor(vehicle.model, vehicle.fuel, cityId, body.data.rupees),
            rupees: body.data.rupees,
          };
    if (milli <= 0) return c.json({ error: "tank_full" }, 409);
    const bankBalance = await vehicleStore(db).fuel(playerId, vehicle.id, milli, rupees, tankMilli(vehicle.model));
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: rupees }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), milli, rupees, cityId, bankBalance }, 201);
  });

  for (const paper of ["puc", "insurance"] as const) {
    app.post(`/${paper}`, async (c) => {
      const body = PickBody.safeParse(await c.req.json().catch(() => ({})));
      if (!body.success) return c.json({ error: "invalid_body" }, 400);
      const playerId = c.get("playerId");
      const db = deps.db(c.env);
      const now = deps.now();
      const vehicle = pick(await vehicleStore(db).get(playerId), body.data.vehicleId);
      if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
      const spec = MODELS[vehicle.model];
      const price = paper === "puc" ? spec.puc : spec.insurance;
      // Insurance renewed early adds on to what is left; a PUC is a fresh test, valid from today.
      const from = paper === "puc" ? now : Math.max(now, vehicle.insuredUntil);
      const until = addGameMinutes(from, VALIDITY_DAYS[paper] * DAY);
      const bankBalance = await vehicleStore(db).papers(playerId, vehicle.id, paper, price, until);
      if (bankBalance === null) return c.json({ error: "insufficient_funds", price }, 402);
      return c.json({ ...view(await vehicleStore(db).get(playerId), now), price, bankBalance }, 201);
    });
  }

  app.post("/helmet", async (c) => {
    const body = PickBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const vehicle = pick(await vehicleStore(db).get(playerId), body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (MODELS[vehicle.model].kind !== "two-wheeler") return c.json({ error: "not_two_wheeler" }, 400);
    if (vehicle.helmet) return c.json({ error: "has_helmet" }, 409);
    const bankBalance = await vehicleStore(db).helmet(playerId, vehicle.id, HELMET_PRICE);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: HELMET_PRICE }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price: HELMET_PRICE, bankBalance }, 201);
  });

  app.post("/rc", async (c) => {
    const body = PickBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const vehicle = pick(await vehicleStore(db).get(playerId), body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (vehicle.rcTransferred) return c.json({ error: "rc_done" }, 409);
    const price = rcTransferFee(vehicle.model);
    const bankBalance = await vehicleStore(db).transferRc(playerId, vehicle.id, price);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price, bankBalance }, 201);
  });

  app.post("/release", async (c) => {
    const body = PickBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const vehicle = pick(await vehicleStore(db).get(playerId), body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (vehicle.impoundedAt === null) return c.json({ error: "not_impounded" }, 409);
    const price = impoundDue(vehicle.model, vehicle.impoundedAt, now);
    const bankBalance = await vehicleStore(db).release(playerId, vehicle.id, price);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price }, 402);
    return c.json({ ...view(await vehicleStore(db).get(playerId), now), price, bankBalance }, 201);
  });

  /** The licence test's questions for a class, today: the same until the game day turns. */
  app.get("/licence/:kind", async (c) => {
    const kind = KindSchema.safeParse(c.req.param("kind"));
    if (!kind.success) return c.json({ error: "invalid_kind" }, 400);
    const playerId = c.get("playerId");
    const { day } = gameDay(deps.now());
    const questions = licenceTest(`${playerId}|${kind.data}|${day}`).map(({ answer: _a, ...q }) => q);
    return c.json({ kind: kind.data, fee: licenceFee(kind.data), questions });
  });

  app.post("/licence", async (c) => {
    const body = LicenceBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const state = await vehicleStore(db).get(playerId);
    const { kind, answers } = body.data;
    if (state.licences.includes(kind)) return c.json({ error: "has_licence" }, 409);
    const price = licenceFee(kind);
    const questions = licenceTest(`${playerId}|${kind}|${gameDay(now).day}`);
    const passed = passesLicence(questions, answers);
    const bankBalance = await vehicleStore(db).licence(playerId, kind, price, passed, now);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price }, 402);
    const right = questions.filter((q) => answers[q.id] === q.answer).length;
    return c.json(
      { ...view(await vehicleStore(db).get(playerId), now), passed, right, of: questions.length, price, bankBalance },
      201,
    );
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
    const vehicle = pick(state, body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (vehicle.impoundedAt !== null) return c.json({ error: "impounded" }, 409);
    const quote = quoteFor(state, vehicle, now);
    if (quote.value !== body.data.value) return c.json({ error: "price_changed", resale: quote }, 409);
    if (quote.net < 0) return c.json({ error: "challans_exceed", resale: quote }, 409);
    const name = MODELS[vehicle.model].name;
    const note =
      quote.challansDue > 0 ? `Sold ${name} on OldX (less ₹${quote.challansDue} challans)` : `Sold ${name} on OldX`;
    const bankBalance = await vehicleStore(db).sell(playerId, vehicle.id, { ...quote, now, note });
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
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    const state = await vehicleStore(db).get(playerId);
    const vehicle = pick(state, body.data.vehicleId);
    if (!vehicle) return c.json({ error: "no_vehicle" }, 409);
    if (vehicle.impoundedAt !== null)
      return c.json({ error: "impounded", price: impoundDue(vehicle.model, vehicle.impoundedAt, now) }, 409);
    const { parking } = body.data;
    const to = canonicalPlace(body.data.to, life.areaId);
    if (placeKey(to) === placeKey(here.place)) return c.json({ error: "same_place" }, 400);
    const km = driveKm(ncrMap, here.place, to, life.areaId);
    if (km === null) return c.json({ error: "unknown_place" }, 400);
    if (km > DRIVE_RANGE_KM) return c.json({ error: "too_far" }, 400);
    const fuel = fuelNeeded(vehicle.model, km);
    if (vehicle.fuel < fuel) return c.json({ error: "low_fuel", need: fuel, have: vehicle.fuel }, 409);
    const fee = parkingFee(vehicle.model, parking, to);
    if (life.bankBalance < fee) return c.json({ error: "insufficient_funds", price: fee }, 402);
    const { day, hour } = gameDay(now);
    const offences = driveChallans({
      seed: driveSeed(playerId, here.place, to, day, hour),
      model: vehicle.model,
      helmet: vehicle.helmet,
      pucValid: vehicle.pucUntil > now,
      insured: vehicle.insuredUntil > now,
      // Your own society's gate at Home: nobody tows from there.
      parking: to.kind === "home" ? "lot" : parking,
      licensed: state.licences.includes(MODELS[vehicle.model].kind),
      rcTransferred: vehicle.rcTransferred,
    });
    const fines = offences.map((offence) => ({ offence, amount: CHALLANS[offence].amount }));
    const towed = offences.includes("no-parking");
    const minutes = driveMinutes(vehicle.model, km);
    const trip = { from: here.place, to, departsAt: now, arrivesAt: arrivalTime(now, minutes), fare: fee };
    const bankBalance = await vehicleStore(db).drive(playerId, vehicle.id, trip, fuel, fines, towed);
    if (bankBalance === null) return c.json({ error: "in_transit" }, 409);
    return c.json(
      {
        place: to,
        trip,
        now,
        km,
        minutes,
        fuelUsed: fuel,
        parking: fee,
        challans: fines,
        towed,
        vehicleId: vehicle.id,
        bankBalance,
      },
      201,
    );
  });

  return app;
}
