import { isPeak } from "./metro-rules";
import { type Destination, rideKm } from "./ride";
import type { NcrMap } from "./schema/map";
import { type Place, placeKey } from "./travel";
import { seededRng } from "./world/random";

/**
 * Shared e-rickshaws at metro station exits, for the last mile: four seats, a flat ₹10-30 a
 * seat by distance, slow, and the driver will not leave until the seats are full. Pure, so
 * the Worker and the client agree; the Worker's figures are the ones charged.
 */

/** How far an e-rickshaw goes from its station. */
export const ERICKSHAW_RANGE_KM = 3.5;
/** Most places one stand serves. */
export const ERICKSHAW_MAX_DESTINATIONS = 5;
/** Passengers it waits for: four on the seats (and two more on the edge, unofficially). */
export const ERICKSHAW_SEATS = 4;
/** World Clock minutes a road km takes: about 12 km/h. */
export const ERICKSHAW_MINUTES_PER_KM = 5;

type MapPart = Pick<NcrMap, "stations" | "areas" | "hubs">;

/** The nearby places the stand at a station serves, nearest first. Only stations have stands. */
export function erickshawDestinations(map: MapPart, from: Place, homeAreaId: string): Destination[] {
  if (from.kind !== "station") return [];
  const all: Place[] = [
    { kind: "home" },
    ...map.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
    ...map.stations.map((s) => ({ kind: "station" as const, id: s.id })),
  ];
  const near: Destination[] = [];
  for (const place of all) {
    if (placeKey(place) === placeKey(from)) continue;
    const km = rideKm(map, from, place, homeAreaId);
    if (km !== null && km <= ERICKSHAW_RANGE_KM) near.push({ place, km: Math.max(0.5, km) });
  }
  near.sort((a, b) => a.km - b.km);
  const picked = near.slice(0, ERICKSHAW_MAX_DESTINATIONS);
  const home = near.find((d) => d.place.kind === "home");
  if (home && !picked.includes(home)) picked[picked.length - 1] = home;
  return picked;
}

/** A seat's fare: ₹10 for a short hop, ₹20 up to 2.5 km, ₹30 beyond. */
export function erickshawFare(km: number): number {
  return km <= 1.5 ? 10 : km <= 2.5 ? 20 : 30;
}

export type ErickshawQuote = {
  km: number;
  fare: number;
  /** Seats already taken when the Player gets in (the Player takes one more). */
  seatsTaken: number;
  /** World Clock minutes until it fills and leaves. */
  waitMinutes: number;
  rideMinutes: number;
};

/**
 * Seeded by who, where and when (game day and hour), so asking again gives the same answer:
 * 0-3 seats already taken, and each empty seat takes 1-3 minutes to fill (1-2 at peak, when
 * the exit pours out people).
 */
export function erickshawQuote(opts: { seed: string; km: number; minuteOfDay: number }): ErickshawQuote {
  const rng = seededRng(opts.seed);
  const seatsTaken = rng.int(0, ERICKSHAW_SEATS - 1);
  const peak = isPeak(opts.minuteOfDay);
  let waitMinutes = 0;
  for (let seat = seatsTaken + 1; seat < ERICKSHAW_SEATS; seat++) waitMinutes += rng.int(1, peak ? 2 : 3);
  return {
    km: opts.km,
    fare: erickshawFare(opts.km),
    seatsTaken,
    waitMinutes,
    rideMinutes: Math.max(2, Math.round(opts.km * ERICKSHAW_MINUTES_PER_KM)),
  };
}

/** The seed for one stand's quote: the same Player, station, game day and hour wait the same. */
export function erickshawSeed(playerId: string, from: Place, gameDay: string, hour: number): string {
  return `erick|${playerId}|${placeKey(from)}|${gameDay}|${hour}`;
}
