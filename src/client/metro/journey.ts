import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { type JourneyLeg, journeyLegs } from "../../shared/metro-trip";
import { type Place, PlaceSchema } from "../../shared/travel";

/**
 * A metro journey the Player has set out on from the map: where to, and how. Kept in
 * sessionStorage so it survives the scene changes (street, station, map) along the way.
 * `walk` mode: the Player walks the station themselves. `quick` mode: the Smart Card does
 * it on the map (same counter, gates, waits and fares, without the walking).
 */
export type Journey = {
  to: Place;
  toName: string;
  /** The station the Player leaves the metro at. */
  finalStationId: string;
  mode: "walk" | "quick";
};

const KEY = "dihaadi.metro.journey";
const INSIDE = "dihaadi.metro.inside";
export const network = metroNetwork(ncrMap);

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function currentJourney(): Journey | null {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as Journey;
    if (!PlaceSchema.safeParse(j.to).success || typeof j.finalStationId !== "string") return null;
    return j;
  } catch {
    return null;
  }
}

export function startJourney(journey: Journey): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(journey));
  } catch {
    // Private mode: the journey just is not remembered.
  }
}

export function endJourney(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}

/** A hint that the Player is past the fare gates (the server has the truth; this steers scenes). */
export function insideHint(): boolean {
  try {
    return storage()?.getItem(INSIDE) === "1";
  } catch {
    return false;
  }
}

export function setInsideHint(inside: boolean): void {
  try {
    if (inside) storage()?.setItem(INSIDE, "1");
    else storage()?.removeItem(INSIDE);
  } catch {
    // Ignore.
  }
}

/** The legs still to go from a station to the journey's last station; empty when there. */
export function legsFrom(stationId: string, finalStationId: string): JourneyLeg[] {
  if (stationId === finalStationId) return [];
  const route = network.route(stationId, finalStationId);
  return route ? journeyLegs(ncrMap, route) : [];
}

/** The next leg from a station on the journey, or null if the Player is at its last station. */
export function nextLeg(stationId: string, journey: Pick<Journey, "finalStationId"> | null): JourneyLeg | null {
  if (!journey) return null;
  return legsFrom(stationId, journey.finalStationId)[0] ?? null;
}

export function stationName(id: string): string {
  return ncrMap.stations.find((s) => s.id === id)?.name ?? id;
}

export function lineOf(id: string) {
  return ncrMap.lines.find((l) => l.id === id);
}

/** The lines calling at a station, for its escalators and chips. */
export function linesAt(stationId: string) {
  return ncrMap.lines.filter((l) => l.stations.includes(stationId));
}

/** The train the Player is on, so arriving puts them on the right platform. */
export type LastRide = { lineId: string; heading: "up" | "down"; toStationId: string };
const RIDE = "dihaadi.metro.ride";

export function rememberRide(ride: LastRide): void {
  try {
    storage()?.setItem(RIDE, JSON.stringify(ride));
  } catch {
    // Ignore.
  }
}

/** The ride that ends at `stationId`, once: it is forgotten as it is read. */
export function takeRide(stationId: string): LastRide | null {
  try {
    const raw = storage()?.getItem(RIDE);
    if (!raw) return null;
    storage()?.removeItem(RIDE);
    const ride = JSON.parse(raw) as LastRide;
    return ride.toStationId === stationId ? ride : null;
  } catch {
    return null;
  }
}
