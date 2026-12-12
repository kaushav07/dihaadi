import type { MetroNetwork } from "../../shared/metro";
import type { NcrMap } from "../../shared/schema/map";
import { type Place, planTrip } from "../../shared/travel";
import type { Point } from "./geometry";

type RouteMap = Pick<NcrMap, "stations" | "areas" | "hubs" | "lines">;

/** Colour of the walk to and from a station, and of walking links. */
export const WALK_COLOUR = "#FFF6E0";

/**
 * A trip drawn on the map: the points it passes through in order, the colour of each
 * segment (the line ridden, or the walk colour), and which points are stations the train
 * stops at, for the little hops. `segments[i]` runs from `points[i]` to `points[i + 1]`.
 */
export type RouteShape = {
  points: Point[];
  colours: string[];
  /** Indices into `points` that are stations. */
  stops: number[];
  /** Station id at each index in `stops`. */
  stopIds: string[];
};

/** The shape of the trip between two places as `planTrip` routes it, or null if there is none. */
export function routeShape(
  map: RouteMap,
  network: MetroNetwork,
  homeAreaId: string,
  from: Place,
  to: Place,
  pointOf: (place: Place) => Point | null,
): RouteShape | null {
  const plan = planTrip(map, network, homeAreaId, from, to);
  if (typeof plan === "string") return null;
  const stations = new Map(map.stations.map((s) => [s.id, s]));
  const colourOf = new Map(map.lines.map((l) => [l.id, l.colour]));
  const shape: RouteShape = { points: [], colours: [], stops: [], stopIds: [] };
  let lastStation: string | null = null;

  const push = (p: Point, colour: string) => {
    const prev = shape.points[shape.points.length - 1];
    if (prev && prev.x === p.x && prev.y === p.y) return false;
    if (prev) shape.colours.push(colour);
    shape.points.push({ x: p.x, y: p.y });
    return true;
  };
  const pushStation = (id: string, colour: string) => {
    if (id === lastStation) return;
    const st = stations.get(id);
    if (!st) return;
    lastStation = id;
    if (push(st, colour)) {
      shape.stops.push(shape.points.length - 1);
      shape.stopIds.push(id);
    }
  };

  // A walk that rides nothing (Home to its own station) still needs both ends drawn.
  const start = pointOf(from);
  if (from.kind === "station") pushStation(from.id, WALK_COLOUR);
  else if (start) push(start, WALK_COLOUR);
  for (const leg of plan.route.legs) {
    if (leg.kind === "ride") {
      const colour = colourOf.get(leg.lineId) ?? WALK_COLOUR;
      // The first station of a ride is reached on foot (or is where the last leg ended).
      leg.stationIds.forEach((id, i) => {
        pushStation(id, i === 0 ? WALK_COLOUR : colour);
      });
    } else {
      pushStation(leg.fromStationId, WALK_COLOUR);
      pushStation(leg.toStationId, WALK_COLOUR);
    }
  }
  const end = pointOf(to);
  if (to.kind === "station") pushStation(to.id, WALK_COLOUR);
  else if (end) push(end, WALK_COLOUR);
  return shape.points.length >= 2 ? shape : null;
}

/** Where along a shape a fraction `t` (0-1, by length) is: the point, its segment, and the heading in degrees. */
export function along(shape: Pick<RouteShape, "points">, t: number): { p: Point; segment: number; angle: number } {
  const pts = shape.points;
  const first = pts[0] ?? { x: 0, y: 0 };
  if (pts.length < 2) return { p: { ...first }, segment: 0, angle: 0 };
  const lengths = pts.slice(1).map((p, i) => Math.hypot(p.x - (pts[i] as Point).x, p.y - (pts[i] as Point).y));
  const total = lengths.reduce((a, b) => a + b, 0);
  let left = Math.min(1, Math.max(0, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i] as number;
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    if ((left <= len && len > 0) || i === lengths.length - 1) {
      const k = len > 0 ? Math.min(1, left / len) : 1;
      return {
        p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
        segment: i,
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      };
    }
    left -= len;
  }
  return { p: { ...first }, segment: 0, angle: 0 };
}
