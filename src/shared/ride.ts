import { z } from "zod";
import type { NcrMap } from "./schema/map";
import { type Place, placeKey } from "./travel";
import { seededRng } from "./world/random";

/**
 * Rides by road: a parked auto-rickshaw hailed in the street (haggled with its driver), or a
 * cab booked on the Ubar app (fixed price, no haggling). Pure, so the Worker and the client
 * work out the same fares; the Worker's figure is the one that is charged.
 */
export const RideModeSchema = z.enum(["auto", "ubar"]);
export type RideMode = z.infer<typeof RideModeSchema>;

/** Map grid units in a kilometre: Rajiv Chowk to Cyber City is about 25 km and 287 units. */
export const UNITS_PER_KM = 11.5;
/** How far an auto goes. Further than this the driver laughs. */
export const AUTO_RANGE_KM = 9;
/** How far a Ubar goes. */
export const UBAR_RANGE_KM = 25;
/** Most places offered at once. */
export const MAX_DESTINATIONS = { auto: 6, ubar: 8 } as const;
/** Haggles allowed with one driver before he has had enough. */
export const MAX_HAGGLES = 2;
/** Night charge on the meter: "dedh guna" (one and a half). */
export const NIGHT_MULTIPLIER = 1.5;
/** Ubar's night surge. */
export const UBAR_SURGE = 1.4;
/** Drivers at one stand, numbered from 0. */
export const MAX_DRIVER = 15;

/** Late night on the World Clock, 23:00 to 06:00: autos charge the night rate. */
export function isNightCharge(hour: number): boolean {
  return hour >= 23 || hour < 6;
}

/** A place's point on the 0-1000 map grid. Home (or any Area) sits just beside its Area's first station. */
export function mapPoint(
  map: Pick<NcrMap, "stations" | "areas" | "hubs">,
  place: Place,
  homeAreaId: string,
): { x: number; y: number } | null {
  if (place.kind === "station") return map.stations.find((s) => s.id === place.id) ?? null;
  if (place.kind === "hub") return map.hubs.find((h) => h.id === place.id) ?? null;
  const areaId = place.kind === "area" ? place.id : homeAreaId;
  const stationId = map.areas.find((a) => a.id === areaId)?.nearestStationIds[0];
  const station = map.stations.find((s) => s.id === stationId);
  return station ? { x: station.x + 6, y: station.y + 6 } : null;
}

/** Road kilometres between two places (straight line, one decimal), or null if either is unknown. */
export function rideKm(
  map: Pick<NcrMap, "stations" | "areas" | "hubs">,
  from: Place,
  to: Place,
  homeAreaId: string,
): number | null {
  const a = mapPoint(map, from, homeAreaId);
  const b = mapPoint(map, to, homeAreaId);
  if (!a || !b) return null;
  return Math.round((Math.hypot(a.x - b.x, a.y - b.y) / UNITS_PER_KM) * 10) / 10;
}

export function rangeKm(mode: RideMode): number {
  return mode === "auto" ? AUTO_RANGE_KM : UBAR_RANGE_KM;
}

export type Destination = { place: Place; km: number };

/** The nearest places a ride goes to from here, nearest first. Home is offered whenever it is in range. */
export function rideDestinations(
  map: Pick<NcrMap, "stations" | "areas" | "hubs">,
  from: Place,
  homeAreaId: string,
  mode: RideMode,
): Destination[] {
  const here = placeKey(from);
  const range = rangeKm(mode);
  const all: Place[] = [
    { kind: "home" },
    ...map.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
    ...map.stations.map((s) => ({ kind: "station" as const, id: s.id })),
  ];
  const near: Destination[] = [];
  for (const place of all) {
    if (placeKey(place) === here) continue;
    const km = rideKm(map, from, place, homeAreaId);
    if (km !== null && km <= range) near.push({ place, km });
  }
  near.sort((a, b) => a.km - b.km);
  const picked = near.slice(0, MAX_DESTINATIONS[mode]);
  const home = near.find((d) => d.place.kind === "home");
  if (home && !picked.includes(home)) picked[picked.length - 1] = home;
  return picked;
}

/** The Delhi auto meter: ₹30 for the first 1.5 km, then ₹11 a km. */
export function meterFare(km: number): number {
  return Math.round(30 + Math.max(0, km - 1.5) * 11);
}

/** Ubar's price before surge: a booking fee and ₹14 a km. */
export function ubarFare(km: number): number {
  return Math.round(49 + km * 14);
}

/** World Clock minutes for the ride: Delhi traffic does about 20 km an hour. Ubar first waits for a pickup. */
export function rideMinutes(km: number, mode: RideMode): number {
  return Math.round((mode === "ubar" ? 8 : 3) + km * 3);
}

/** What the driver said to the last offer. */
export type HaggleOutcome = "ask" | "agreed" | "meter-kharab" | "refused";

export type RideQuote = {
  mode: RideMode;
  km: number;
  /** What the meter (or Ubar) would show, night charge included. */
  meter: number;
  night: boolean;
  /** What the Player pays if they get in now. */
  fare: number;
  minutes: number;
  haggles: number;
  outcome: HaggleOutcome;
  /** Set when the weather put the fare up (rain, a waterlogged road): the multiplier. */
  weather?: number;
};

const roundTo5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * The fare after `haggles` haggles. Seeded by `seed` (who, from where, to where, which driver,
 * which game day), so asking again gives the same answers: the first ask is 25-60% over the
 * meter; each haggle either knocks 10-20% off (never under the meter), gets "meter kharab hai"
 * and no change, or makes him refuse. Once he refuses, he stays refused.
 */
export function rideQuote(opts: {
  seed: string;
  km: number;
  hour: number;
  mode: RideMode;
  haggles: number;
  /** The weather's surcharge (`autoFareSurcharge`): rain and waterlogged roads put fares up. */
  weather?: number;
}): RideQuote {
  const { km, mode } = opts;
  const night = isNightCharge(opts.hour);
  const minutes = rideMinutes(km, mode);
  const wet = opts.weather !== undefined && opts.weather > 1 ? opts.weather : 1;
  const extra = wet > 1 ? { weather: wet } : {};
  if (mode === "ubar") {
    const meter = Math.round(ubarFare(km) * (night ? UBAR_SURGE : 1) * wet);
    return { mode, km, meter, night, fare: meter, minutes, haggles: 0, outcome: "ask", ...extra };
  }
  const meter = Math.round(meterFare(km) * (night ? NIGHT_MULTIPLIER : 1) * wet);
  const rng = seededRng(opts.seed);
  let fare = roundTo5(meter * (1.25 + rng.next() * 0.35));
  let outcome: HaggleOutcome = "ask";
  const haggles = Math.max(0, Math.min(MAX_HAGGLES, Math.floor(opts.haggles)));
  for (let i = 1; i <= haggles; i++) {
    const roll = rng.next();
    const cut = 0.1 + rng.next() * 0.1;
    if (outcome === "refused") continue;
    // The second haggle tries his patience more.
    const agree = i === 1 ? 0.55 : 0.4;
    const hold = i === 1 ? 0.8 : 0.65;
    if (roll < agree) {
      fare = Math.max(roundTo5(meter), roundTo5(fare * (1 - cut)));
      outcome = "agreed";
    } else if (roll < hold) outcome = "meter-kharab";
    else outcome = "refused";
  }
  return { mode, km, meter, night, fare, minutes, haggles, outcome, ...extra };
}

/** The seed for one driver's quotes: the same Player, trip, driver and game day always haggle the same way. */
export function rideSeed(playerId: string, from: Place, to: Place, driver: number, gameDay: string): string {
  return `${playerId}|${placeKey(from)}|${placeKey(to)}|${driver}|${gameDay}`;
}
