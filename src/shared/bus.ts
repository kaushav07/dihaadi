import { z } from "zod";
import data from "../../data/transport/buses.json";
import { clockMinutes, isPeak } from "./metro-rules";
import { mapPoint, UNITS_PER_KM } from "./ride";
import type { NcrMap } from "./schema/map";
import { HOME, type Place, placeFromKey, placeKey } from "./travel";

/**
 * DTC and cluster buses: routes with real numbers between places on the map, a wait for the
 * next bus, a conductor's ticket by distance and a slow ride. Pure, so the Worker and the
 * client agree; the Worker's figures are the ones charged.
 */

/** Bus colours on Delhi roads: DTC's red AC and green CNG low-floors, the cluster's orange AC and red CNG. */
export const LiverySchema = z.enum(["red-ac", "orange-ac", "green-cng", "red-cng"]);
export type Livery = z.infer<typeof LiverySchema>;

export const LIVERIES: Record<Livery, { ac: boolean; operator: "DTC" | "Cluster"; label: string; colour: string }> = {
  "red-ac": { ac: true, operator: "DTC", label: "DTC red AC low-floor", colour: "#C8102E" },
  "orange-ac": { ac: true, operator: "Cluster", label: "Cluster orange AC", colour: "#F28C28" },
  "green-cng": { ac: false, operator: "DTC", label: "DTC green CNG", colour: "#2E8B57" },
  "red-cng": { ac: false, operator: "Cluster", label: "Cluster red CNG", colour: "#B22222" },
};

const BusRouteSchema = z.object({
  number: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  fleet: z.array(LiverySchema).min(1),
  headway: z.object({ peak: z.number().positive(), offPeak: z.number().positive() }),
  first: z.string().regex(/^\d\d:\d\d$/),
  last: z.string().regex(/^\d\d:\d\d$/),
  stops: z.array(z.string()).min(2),
  source: z.string(),
});
export type BusRoute = z.infer<typeof BusRouteSchema>;

export const busRoutes: BusRoute[] = z.object({ routes: z.array(BusRouteSchema) }).parse(data).routes;

/** Roads wind: bus kilometres are the straight line times this. */
export const ROAD_FACTOR = 1.25;
/** World Clock minutes a bus takes per road km, stops and jams included (about 17 km/h, like route 534). */
export const BUS_MINUTES_PER_KM = 3.5;

/** Women with a Pink Saheli Smart Card ride free (paper pink tickets ended on 31 August 2026). */
export const PINK_NOTE =
  "Women with a Pink Saheli Smart Card ride DTC and cluster buses free. Paper pink tickets ended on 31 August 2026.";

/** The conductor's fare: non-AC ₹5/10/15, AC ₹10/15/20/25, by distance. */
export function busFare(km: number, ac: boolean): number {
  if (ac) return km <= 4 ? 10 : km <= 8 ? 15 : km <= 12 ? 20 : 25;
  return km <= 4 ? 5 : km <= 10 ? 10 : 15;
}

export function busRideMinutes(km: number): number {
  return Math.max(3, Math.round(km * BUS_MINUTES_PER_KM));
}

export function findBusRoute(number: string): BusRoute | undefined {
  return busRoutes.find((r) => r.number === number);
}

/**
 * The stop key for a place: Home is its Area's street (`area:<id>`), so a route through a Home
 * area stops at the Player's door; stations and hubs are their own key.
 */
export function stopKey(place: Place, homeAreaId = ""): string {
  return place.kind === "home" ? `area:${homeAreaId}` : placeKey(place);
}

/** The place a stop key stands for, to the Player whose Home is in `homeAreaId`; null if not theirs. */
export function stopPlace(key: string, homeAreaId = ""): Place | null {
  if (key.startsWith("area:")) return key === `area:${homeAreaId}` ? HOME : null;
  return placeFromKey(key);
}

/** The routes that stop at `place` (Home: at the Home area's street). */
export function busRoutesAt(place: Place, homeAreaId = ""): BusRoute[] {
  const key = stopKey(place, homeAreaId);
  return busRoutes.filter((r) => r.stops.includes(key));
}

type MapPart = Pick<NcrMap, "stations" | "areas" | "hubs">;

/** Where a stop is on the map: an Area's street sits by its nearest station, as Home does. */
function stopPoint(map: MapPart, key: string): { x: number; y: number } | null {
  if (key.startsWith("area:")) return mapPoint(map, HOME, key.slice("area:".length));
  const place = placeFromKey(key);
  return place && mapPoint(map, place, "");
}

/** Road km along a route from stop `a` to stop `b` (either way), one decimal. */
export function busKm(map: MapPart, route: BusRoute, a: number, b: number): number {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  let units = 0;
  for (let i = lo; i < hi; i++) {
    const pp = stopPoint(map, route.stops[i] as string);
    const qq = stopPoint(map, route.stops[i + 1] as string);
    if (pp && qq) units += Math.hypot(pp.x - qq.x, pp.y - qq.y);
  }
  return Math.round((units / UNITS_PER_KM) * ROAD_FACTOR * 10) / 10;
}

/** Minutes from the terminus a bus left to stop `i`, in the direction of travel. */
function offsetAt(map: MapPart, route: BusRoute, i: number, up: boolean): number {
  const terminus = up ? 0 : route.stops.length - 1;
  return i === terminus ? 0 : busRideMinutes(busKm(map, route, terminus, i));
}

/** Longest wait the stop offers; before the first bus of the morning it says "no bus" instead. */
export const MAX_BUS_WAIT = 60;

export type NextBus = { waitMinutes: number; livery: Livery; ac: boolean };

/**
 * The next bus at stop `at` heading towards stop `toward`, at `minuteOfDay` on the World Clock:
 * buses leave each terminus every headway (shorter at peak) from the first bus to the last,
 * and reach a stop after their ride from the terminus. Null when no bus comes within
 * {@link MAX_BUS_WAIT} minutes (late at night or before the first bus).
 */
export function nextBus(
  map: MapPart,
  route: BusRoute,
  at: number,
  toward: number,
  minuteOfDay: number,
): NextBus | null {
  const up = toward > at;
  const offset = offsetAt(map, route, at, up);
  const first = clockMinutes(route.first);
  const last = clockMinutes(route.last);
  let depart = first;
  let k = 0;
  while (depart <= last) {
    if (depart + offset >= minuteOfDay) {
      // Whole minutes on the board, rounded up: the clock runs between ticks.
      const waitMinutes = Math.ceil(depart + offset - minuteOfDay);
      if (waitMinutes > MAX_BUS_WAIT) return null;
      const livery = route.fleet[(k + (up ? 0 : 1)) % route.fleet.length] as Livery;
      return { waitMinutes, livery, ac: LIVERIES[livery].ac };
    }
    depart += isPeak(depart) ? route.headway.peak : route.headway.offPeak;
    k++;
  }
  return null;
}

export type BusTrip = {
  route: string;
  km: number;
  fare: number;
  livery: Livery;
  ac: boolean;
  waitMinutes: number;
  rideMinutes: number;
};

export type BusError = "no_route" | "not_on_route" | "same_place" | "no_bus";

/** A ticket on route `number` from `from` to `to`, at `minuteOfDay`; Home is the Home area's stop. */
export function busTrip(
  map: MapPart,
  number: string,
  from: Place,
  to: Place,
  minuteOfDay: number,
  homeAreaId = "",
): BusTrip | BusError {
  const route = findBusRoute(number);
  if (!route) return "no_route";
  const a = route.stops.indexOf(stopKey(from, homeAreaId));
  const b = route.stops.indexOf(stopKey(to, homeAreaId));
  if (a === -1 || b === -1) return "not_on_route";
  if (a === b) return "same_place";
  const bus = nextBus(map, route, a, b, minuteOfDay);
  if (!bus) return "no_bus";
  const km = busKm(map, route, a, b);
  return {
    route: route.number,
    km,
    fare: busFare(km, bus.ac),
    livery: bus.livery,
    ac: bus.ac,
    waitMinutes: bus.waitMinutes,
    rideMinutes: busRideMinutes(km),
  };
}
