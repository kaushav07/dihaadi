import { z } from "zod";
import { addGameMinutes } from "./clock";
import type { MetroNetwork, MetroRoute } from "./metro";
import { MapId, type NcrMap } from "./schema/map";

/**
 * Where a Player can be on the NCR Map: their Home, a metro station, a work
 * hub (where Company offices are), or another residential Area's street, reached
 * on foot from a neighbouring place (their own Area is always `home`).
 */
export const PlaceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("home") }),
  z.object({ kind: z.literal("station"), id: MapId }),
  z.object({ kind: z.literal("hub"), id: MapId }),
  z.object({ kind: z.literal("area"), id: MapId }),
]);
export type Place = z.infer<typeof PlaceSchema>;

export const HOME: Place = { kind: "home" };

/** World Clock minutes to walk between a Home or hub and its nearest station. */
export const ACCESS_MINUTES = 10;

/** A trip in progress. Times are real UTC milliseconds worked out with the World Clock. */
export type Trip = {
  from: Place;
  to: Place;
  departsAt: number;
  arrivesAt: number;
  /** Whole rupees. */
  fare: number;
};

/** The Player's location as the API returns it. */
export type LocationView = {
  /** Where the Player is, or where they are heading while `trip` is set. */
  place: Place;
  trip: Trip | null;
  /** Server time, so the client can measure its clock offset. */
  now: number;
};

/** One string per place, for storage and for comparing places. */
export function placeKey(place: Place): string {
  return place.kind === "home" ? "home" : `${place.kind}:${place.id}`;
}

export function placeFromKey(key: string): Place | null {
  if (key === "home") return HOME;
  const [kind, id] = key.split(":");
  const parsed = PlaceSchema.safeParse({ kind, id });
  return parsed.success ? parsed.data : null;
}

/**
 * The street a place opens onto, as one string: Home is its Area's street (`area:<id>`), the
 * same key a visited Area has, so the two compare equal.
 */
export function streetKey(place: Place, homeAreaId: string): string {
  return place.kind === "home" ? `area:${homeAreaId}` : placeKey(place);
}

/** The place as the server stores it: the Player's own Area is always Home. */
export function canonicalPlace(place: Place, homeAreaId: string): Place {
  return place.kind === "area" && place.id === homeAreaId ? HOME : place;
}

/**
 * The live presence room for a place, or null for Home, which is private.
 * Hub and station ids can be the same (`ito`), so the kind is part of the id.
 */
export function presenceLocationId(place: Place): string | null {
  return place.kind === "home" ? null : `${place.kind}-${place.id}`;
}

/** The stations a place is reached from, or null if the place is not on the map. */
export function placeStations(map: Pick<NcrMap, "stations" | "areas" | "hubs">, place: Place, homeAreaId: string) {
  if (place.kind === "station") {
    return map.stations.some((s) => s.id === place.id) ? [place.id] : null;
  }
  if (place.kind === "hub") return map.hubs.find((h) => h.id === place.id)?.nearestStationIds ?? null;
  if (place.kind === "area") return map.areas.find((a) => a.id === place.id)?.nearestStationIds ?? null;
  return map.areas.find((a) => a.id === homeAreaId)?.nearestStationIds ?? null;
}

export type TripPlan = {
  route: MetroRoute;
  fare: number;
  /** World Clock minutes, door to door. */
  minutes: number;
};

export type PlanError = "unknown_place" | "same_place" | "no_route";

/** Plans a metro trip between two places: walk to a station, ride, walk out. */
export function planTrip(
  map: Pick<NcrMap, "stations" | "areas" | "hubs">,
  network: MetroNetwork,
  homeAreaId: string,
  from: Place,
  to: Place,
): TripPlan | PlanError {
  const fromStations = placeStations(map, from, homeAreaId);
  const toStations = placeStations(map, to, homeAreaId);
  if (!fromStations || !toStations) return "unknown_place";
  if (streetKey(from, homeAreaId) === streetKey(to, homeAreaId)) return "same_place";
  const route = network.route(fromStations, toStations);
  if (!route) return "no_route";
  const access = (from.kind === "station" ? 0 : ACCESS_MINUTES) + (to.kind === "station" ? 0 : ACCESS_MINUTES);
  return { route, fare: route.fare, minutes: route.minutes + access };
}

/** When a trip leaving at `departsAt` arrives, on the World Clock. */
export function arrivalTime(departsAt: number, minutes: number): number {
  return addGameMinutes(departsAt, minutes);
}

/** True once the World Clock has reached the trip's arrival. */
export function hasArrived(trip: Pick<Trip, "arrivesAt">, now: number): boolean {
  return now >= trip.arrivesAt;
}
