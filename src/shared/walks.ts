import data from "../../data/map/street-walks.json";
import { ncrMap } from "./map";
import { type StreetWalk, StreetWalkSchema } from "./schema/map";
import { type Place, placeFromKey } from "./travel";

/**
 * Walking between neighbouring places (ADR 0007's "walking edges"): streets that really are next
 * door in Delhi NCR (Lajpat Nagar and Defence Colony, Connaught Place and Janpath) have an exit at
 * the street's edge facing the other. Walking through is free and takes a few World Clock minutes
 * for the real distance. Pure data and lookups: the server checks a walk, the street draws exits.
 */

/** Every walk, validated. Throws at load if the data is invalid. */
export const streetWalks: readonly StreetWalk[] = StreetWalkSchema.array().parse(data);

/** Which edge of a street an exit is on. */
export type WalkSide = "north" | "south" | "east" | "west";

/** A street exit as seen from one end: where it leads, how far and which way. */
export type WalkExit = {
  /** The street it leads to, e.g. `area:defence-colony`. */
  key: string;
  /** That street as a place to travel to (an Area as `area`, never Home). */
  place: Place;
  /** Its display name, e.g. "Defence Colony". */
  name: string;
  metres: number;
  /** World Clock minutes on foot. */
  minutes: number;
  side: WalkSide;
  note: string;
};

/** A steady Delhi walking pace, dodging autos: about 4.8 km an hour. */
export const WALK_METRES_PER_MINUTE = 80;
/** Even next door takes a few minutes: the signal, the crossing, the chaiwala who says hello. */
export const MIN_WALK_MINUTES = 3;

/** World Clock minutes to walk `metres`. */
export function walkMinutes(metres: number): number {
  return Math.max(MIN_WALK_MINUTES, Math.ceil(metres / WALK_METRES_PER_MINUTE));
}

const stations = new Map(ncrMap.stations.map((s) => [s.id, s]));
const hubs = new Map(ncrMap.hubs.map((h) => [h.id, h]));
const areas = new Map(ncrMap.areas.map((a) => [a.id, a]));

/** Where a street is on the map grid: its own point, or for an Area without one, its first station's. */
export function streetPoint(key: string): { x: number; y: number } | null {
  const place = placeFromKey(key);
  if (!place || place.kind === "home") return null;
  if (place.kind === "station") return stations.get(place.id) ?? null;
  if (place.kind === "hub") return hubs.get(place.id) ?? null;
  const area = areas.get(place.id);
  if (!area) return null;
  if (area.x !== undefined && area.y !== undefined) return { x: area.x, y: area.y };
  return stations.get(area.nearestStationIds[0] as string) ?? null;
}

/** A street's display name: the Area's, hub's or station's own. */
export function streetName(key: string): string {
  const place = placeFromKey(key);
  if (!place || place.kind === "home") return key;
  const named = place.kind === "station" ? stations : place.kind === "hub" ? hubs : areas;
  return named.get(place.id)?.name ?? place.id;
}

/** The edge of `from`'s street that faces `to`: whichever way is further, east-west or north-south. */
function sideTowards(from: string, to: string): WalkSide {
  const a = streetPoint(from);
  const b = streetPoint(to);
  if (!a || !b) return "north";
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "east" : "west";
  return dy > 0 ? "south" : "north";
}

function exit(from: string, to: string, walk: StreetWalk): WalkExit | null {
  const place = placeFromKey(to);
  if (!place) return null;
  return {
    key: to,
    place,
    name: streetName(to),
    metres: walk.metres,
    minutes: walkMinutes(walk.metres),
    side: sideTowards(from, to),
    note: walk.note,
  };
}

/** The exits out of a street (`streetKey`), in data order. */
export function walkExits(from: string): WalkExit[] {
  const out: WalkExit[] = [];
  for (const w of streetWalks) {
    const to = w.a === from ? w.b : w.b === from ? w.a : null;
    const e = to ? exit(from, to, w) : null;
    if (e) out.push(e);
  }
  return out;
}

/** The walk from one street to another, or null when they are not next door. */
export function walkBetween(from: string, to: string): WalkExit | null {
  return walkExits(from).find((e) => e.key === to) ?? null;
}
