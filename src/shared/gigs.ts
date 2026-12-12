import { z } from "zod";
import data from "../../data/phone/gigs.json";
import { ncrMap } from "./map";
import { rideKm, rideMinutes } from "./ride";
import type { NcrMap } from "./schema/map";
import type { Outlet } from "./schema/world";
import { type Place, placeKey } from "./travel";
import {
  DRIVE_ROAD_FACTOR,
  driveMinutes,
  MODELS,
  type VehicleKind,
  type VehicleModel,
  type VehicleState,
} from "./vehicle";
import { outletsFor } from "./world/outlets";
import { seededRng } from "./world/random";

/**
 * Gig work: the Player signs up as a delivery partner or a driver on a parody app, goes online,
 * takes an order, physically goes to the pickup, then to the drop, and gets paid per gig. Gigs
 * are a side hustle: no going online during an office shift.
 */
export const GigAppSchema = z.enum(["zwiggy-partner", "zeptoh-rider", "rapidoo", "ubar-driver"]);
export type GigApp = z.infer<typeof GigAppSchema>;

/** Satirical lines for the partner apps (data/phone/gigs.json). */
export const gigLines = z
  .object({
    customers: z.array(z.string().min(1)).min(3),
    passengers: z.array(z.string().min(1)).min(3),
    pickupLines: z.array(z.string().min(1)).min(1),
    rideLines: z.array(z.string().min(1)).min(1),
    dropLines: z.array(z.string().min(1)).min(1),
    lateLines: z.array(z.string().min(1)).min(1),
    tipLines: z.array(z.string().min(1)).min(1),
    noTipLines: z.array(z.string().min(1)).min(1),
    onShiftLines: z.array(z.string().min(1)).min(1),
  })
  .parse(data);

export type GigRules = {
  label: string;
  /** "ride": the Player drives the passenger there (a trip); "delivery": the Player gets there on their own. */
  kind: "delivery" | "ride";
  /** How far the pickup may be from where the Player goes online, and the pickup-to-drop distance. */
  pickupKm: [number, number];
  dropKm: [number, number];
};

export const GIG_APPS: Record<GigApp, GigRules> = {
  "zwiggy-partner": { label: "Zwiggy Partner", kind: "delivery", pickupKm: [0, 6], dropKm: [1.5, 8] },
  "zeptoh-rider": { label: "Zeptoh Rider", kind: "delivery", pickupKm: [0, 3], dropKm: [1, 4] },
  rapidoo: { label: "Rapidoo Captain", kind: "ride", pickupKm: [0, 3], dropKm: [2, 10] },
  "ubar-driver": { label: "Ubar Driver", kind: "ride", pickupKm: [0, 4], dropKm: [4, 20] },
};

/** Why a gig pays extra right now. */
export type Surge = "peak" | "rain" | null;

/** Lunch and dinner rush on the World Clock. */
export function isPeakHour(hour: number): boolean {
  return (hour >= 12 && hour < 14) || (hour >= 19 && hour < 22);
}

/** Whether it rains on a game date: most days in the monsoon (Jul-Sep), one in eight otherwise. */
export function isRainyDay(date: { year: number; month: number; day: number }): boolean {
  const monsoon = date.month >= 7 && date.month <= 9;
  return seededRng(`rain:${date.year}-${date.month}-${date.day}`).chance(monsoon ? 0.55 : 0.12);
}

export function surgeOf(hour: number, rainy: boolean): Surge {
  if (rainy) return "rain";
  return isPeakHour(hour) ? "peak" : null;
}

/** Whole rupees for the trip itself, before tip. */
export function basePay(app: GigApp, km: number, surge: Surge): { base: number; surge: number } {
  let base: number;
  switch (app) {
    // Swiggy/Zomato style: about ₹25 plus ₹6 a km.
    case "zwiggy-partner":
      base = 25 + 6 * km;
      break;
    // Quick commerce pays per short drop: ₹15 plus ₹5 a km.
    case "zeptoh-rider":
      base = 15 + 5 * km;
      break;
    // Bike taxi: ₹15 + ₹9 a km; the captain keeps it all (the app charges a daily "subscription").
    case "rapidoo":
      base = 15 + 9 * km;
      break;
    // Cab: Ubar's ₹49 + ₹14 a km, minus Ubar's 20% "platform fee".
    case "ubar-driver":
      base = (49 + 14 * km) * 0.8;
      break;
  }
  base = Math.round(base);
  const kind = GIG_APPS[app].kind;
  let extra = 0;
  if (surge === "rain") extra = kind === "delivery" ? 25 : Math.round(base * 0.3);
  if (surge === "peak") extra = kind === "delivery" ? 20 : Math.round(base * 0.2);
  return { base, surge: extra };
}

/** World Clock minutes the customer will wait from acceptance before the gig counts as late. */
export function gigDeadlineMinutes(app: GigApp, pickupKm: number, dropKm: number): number {
  const travel = rideMinutes(pickupKm + dropKm, "auto");
  return Math.round(45 + travel * 2 + (app === "zeptoh-rider" ? 0 : 15));
}

/** One order or ride offered to the Player. Places are where to stand: pickup street, then drop street. */
export type GigOffer = {
  id: string;
  app: GigApp;
  pickup: Place;
  /** Who to collect from: a real Outlet, a Zeptoh dark store, or a passenger at the gate. */
  pickupLabel: string;
  drop: Place;
  /** Who it is for. */
  customer: string;
  /** Pickup to drop, road kilometres. */
  km: number;
  /** From where the Player went online to the pickup. */
  pickupKm: number;
  surge: Surge;
  pay: { base: number; surge: number };
  /** World Clock minutes allowed from acceptance. */
  minutes: number;
};

/** An accepted gig, on its way. */
export type ActiveGig = GigOffer & {
  status: "to_pickup" | "to_drop";
  acceptedAt: number;
  deadlineAt: number;
};

type MapLike = Pick<NcrMap, "stations" | "areas" | "hubs">;

/** Every place on the map a gig can start or end at (not Homes: strangers' homes are just "their street"). */
function allPlaces(map: MapLike): Place[] {
  return [
    ...map.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
    ...map.stations.map((s) => ({ kind: "station" as const, id: s.id })),
  ];
}

const FOOD_KINDS = new Set<Outlet["kind"]>(["qsr", "restaurant", "cafe", "sweets", "dhaba", "bakery"]);

/** The food Outlets in a place's street (Home is the Player's own Area). */
export function foodOutletsAt(place: Place, homeAreaId: string): Outlet[] {
  const street = place.kind === "home" ? { kind: "area" as const, id: homeAreaId } : place;
  return outletsFor(street).filter((o) => FOOD_KINDS.has(o.kind));
}

function within(map: MapLike, from: Place, homeAreaId: string, [min, max]: [number, number]) {
  const out: { place: Place; km: number }[] = [];
  for (const place of allPlaces(map)) {
    const km = rideKm(map, from, place, homeAreaId);
    if (km !== null && km >= min && km <= max) out.push({ place, km });
  }
  return out;
}

/**
 * The next gig the app offers, worked out from a seed (the Player, the app and how many offers
 * they have had), so the server can make it again without storing randomness.
 * Null when nothing fits around here (deep in the outskirts).
 */
export function makeOffer(opts: {
  seed: string;
  app: GigApp;
  from: Place;
  homeAreaId: string;
  hour: number;
  rainy: boolean;
  map?: MapLike;
}): GigOffer | null {
  const map = opts.map ?? ncrMap;
  const rules = GIG_APPS[opts.app];
  const rng = seededRng(`gig:${opts.seed}`);
  let pickups = within(map, opts.from, opts.homeAreaId, rules.pickupKm);
  let outlet: Outlet | undefined;
  if (opts.app === "zwiggy-partner") {
    pickups = pickups.filter((p) => foodOutletsAt(p.place, opts.homeAreaId).length > 0);
  }
  if (pickups.length === 0) return null;
  // Nearer pickups come up more often, as the apps do.
  pickups.sort((a, b) => a.km - b.km);
  const pickup = pickups[Math.min(pickups.length - 1, Math.floor(rng.next() ** 2 * pickups.length))] as {
    place: Place;
    km: number;
  };
  if (opts.app === "zwiggy-partner") outlet = rng.pick(foodOutletsAt(pickup.place, opts.homeAreaId));
  const drops = within(map, pickup.place, opts.homeAreaId, rules.dropKm).filter(
    (d) => placeKey(d.place) !== placeKey(pickup.place),
  );
  if (drops.length === 0) return null;
  const drop = rng.pick(drops);
  const surge = surgeOf(opts.hour, opts.rainy);
  const pickupLabel =
    opts.app === "zwiggy-partner"
      ? (outlet?.name ?? "the restaurant")
      : opts.app === "zeptoh-rider"
        ? "Zeptoh dark store (behind the parking)"
        : "Passenger at the metro gate";
  return {
    id: opts.seed,
    app: opts.app,
    pickup: pickup.place,
    pickupLabel,
    drop: drop.place,
    customer: rng.pick(rules.kind === "ride" ? gigLines.passengers : gigLines.customers),
    km: drop.km,
    pickupKm: pickup.km,
    surge,
    pay: basePay(opts.app, drop.km, surge),
    minutes: gigDeadlineMinutes(opts.app, pickup.km, drop.km),
  };
}

/** What a finished gig earns: pay, surge, tip, and the customer's stars. Late gigs get no tip. */
export function settleGig(gig: Pick<ActiveGig, "id" | "pay" | "deadlineAt">, now: number) {
  const rng = seededRng(`settle:${gig.id}`);
  const late = now > gig.deadlineAt;
  const roll = rng.next();
  const tip = late ? 0 : roll < 0.55 ? 0 : roll < 0.8 ? 10 : roll < 0.95 ? 20 : 50;
  const rating = late ? rng.pick([2, 3, 3]) : rng.pick([5, 5, 5, 4]);
  return { late, tip, rating, total: gig.pay.base + gig.pay.surge + tip };
}

/** Partner stats as the app shows them. */
export type GigStats = {
  completed: number;
  earned: number;
  rating: number | null;
  ratings: number;
  /** The partner rating the app ranks you by, in hundredths (shared/gig-rating). */
  stars: number;
  /** Gigs done today (game day) towards the daily incentive. */
  today: number;
  target: { orders: number; bonus: number } | null;
};

export function averageRating(sum: number, count: number): number | null {
  return count === 0 ? null : Math.round((sum / count) * 10) / 10;
}

// ---- Wheels: how the partner gets around on a gig ----

/** The kind of vehicle an app's gigs are done on: Ubar is a cab, the rest go on two wheels. */
export function gigVehicleKind(app: GigApp): VehicleKind {
  return app === "ubar-driver" ? "car" : "two-wheeler";
}

/**
 * Rupees a day to rent a vehicle for ride gigs, as the fleet owners and EV rental hubs charge
 * partners in NCR: an electric scooter for Rapidoo, a CNG WagonR for Ubar.
 */
export const GIG_RENTAL_FEE: Record<VehicleKind, number> = { "two-wheeler": 180, car: 700 };

/**
 * What the partner rides on a gig:
 * - their own scooter, bike or car from the vehicle system (not one the towing crane has);
 * - a company e-bike, which delivery apps hand out at the hub for free;
 * - a vehicle rented for the day (ride apps only), `paid` once the day's rent is in.
 */
export type GigWheels =
  | { kind: "own"; vehicleId: string; model: VehicleModel }
  | { kind: "company-ebike" }
  | { kind: "rental"; vehicle: VehicleKind; fee: number; paid: boolean };

export function gigWheels(
  app: GigApp,
  vehicles: readonly Pick<VehicleState, "id" | "model" | "impoundedAt">[],
  rentedToday: boolean,
): GigWheels {
  const kind = gigVehicleKind(app);
  const own = vehicles.find((v) => v.impoundedAt === null && MODELS[v.model].kind === kind);
  if (own) return { kind: "own", vehicleId: own.id, model: own.model };
  if (GIG_APPS[app].kind === "delivery") return { kind: "company-ebike" };
  return { kind: "rental", vehicle: kind, fee: GIG_RENTAL_FEE[kind], paid: rentedToday };
}

/** Whether the partner can take gigs on these wheels now (a rental needs the day's rent paid). */
export function wheelsReady(wheels: GigWheels): boolean {
  return wheels.kind !== "rental" || wheels.paid;
}

/** Road kilometres for a gig leg: the straight line times the road factor, as when driving. */
export function gigLegKm(straightKm: number): number {
  return Math.round(straightKm * DRIVE_ROAD_FACTOR * 10) / 10;
}

/**
 * World Clock minutes for a gig leg: on your own vehicle as when driving it; a company e-bike
 * tops out at 25 km/h and is a little slower; a rented scooter or cab like any of its kind.
 * There is no fare: getting there is part of the job.
 */
export function gigLegMinutes(wheels: GigWheels, km: number): number {
  switch (wheels.kind) {
    case "own":
      return driveMinutes(wheels.model, km);
    case "company-ebike":
      return Math.round(3 + km * 2.8);
    case "rental":
      return driveMinutes(wheels.vehicle === "car" ? "wagonr" : "activa", km);
  }
}

/** Where the partner is headed next on an accepted gig. */
export function gigTarget(gig: Pick<ActiveGig, "status" | "pickup" | "drop">): Place {
  return gig.status === "to_pickup" ? gig.pickup : gig.drop;
}
