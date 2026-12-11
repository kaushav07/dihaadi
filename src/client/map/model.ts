import type { NcrMap } from "../../shared/schema/map";
import { stationCities } from "./cities";
import {
  bounds,
  centroid,
  closedCurve,
  insidePolygon,
  islandOutline,
  openCurve,
  type Point,
  polyline,
  seeded,
} from "./geometry";
import { LANDMARKS, type Landmark } from "./landmarks";

/**
 * Everything static on the diorama board, worked out once from the map data: one island per
 * city grown round its stations and hubs, trees and fog puffs scattered on it, the Yamuna,
 * the metro lines and the station pins. Pure, so it can be tested without a browser.
 */
export type Island = {
  cityId: string;
  name: string;
  path: string;
  outline: Point[];
  centre: Point;
  label: Point;
  trees: { x: number; y: number; r: number }[];
  fog: { x: number; y: number; r: number }[];
};

export type StationPin = {
  id: string;
  name: string;
  x: number;
  y: number;
  cityId: string;
  colour: string;
  interchange: boolean;
};

export type BoardModel = {
  islands: Island[];
  river: string;
  riverPoints: Point[];
  lines: { id: string; colour: string; d: string; length: number }[];
  stations: StationPin[];
  hubs: { id: string; name: string; x: number; y: number; cityId: string }[];
  landmarks: (Landmark & { x: number; y: number })[];
  stationCity: Map<string, string>;
  box: { minX: number; minY: number; maxX: number; maxY: number };
};

/** Map units of land round each place, so pins never sit on the coast. */
export const ISLAND_MARGIN = 20;
/** Map units of sea kept between two cities' islands. */
export const ISLAND_GAP = 12;

/**
 * The Yamuna, in map units, north to south: between Kashmere Gate and Shastri Park,
 * Indraprastha and Yamuna Bank, past Okhla Bird Sanctuary and on east of Faridabad.
 */
export const YAMUNA: readonly Point[] = [
  { x: 462, y: 10 },
  { x: 480, y: 80 },
  { x: 492, y: 130 },
  { x: 506, y: 178 },
  { x: 514, y: 214 },
  { x: 528, y: 252 },
  { x: 541, y: 289 },
  { x: 556, y: 328 },
  { x: 578, y: 360 },
  { x: 606, y: 386 },
  { x: 624, y: 410 },
  { x: 640, y: 452 },
  { x: 655, y: 515 },
  { x: 668, y: 590 },
  { x: 690, y: 680 },
  { x: 706, y: 780 },
];

/**
 * Where a city's name goes: in the sea just below or above its island, whichever side is
 * further from the other cities' places, so Ghaziabad's name never lands on Noida.
 */
export function labelSpot(
  b: { minX: number; minY: number; maxX: number; maxY: number },
  foreign: Point[],
  halfWidth = 0,
): Point {
  const cx = (b.minX + b.maxX) / 2;
  const spots = [
    { x: cx, y: b.maxY + 30 },
    { x: cx, y: b.minY - 12 },
  ];
  // Measured at both ends of the name as well as its middle.
  const room = (p: Point) =>
    Math.min(
      99,
      ...[-halfWidth, 0, halfWidth].flatMap((dx) => foreign.map((f) => Math.hypot(f.x - p.x - dx, f.y - p.y))),
    );
  return spots.reduce((best, p) => (room(p) > room(best) + 10 ? p : best));
}

export function buildBoard(map: Pick<NcrMap, "cities" | "stations" | "areas" | "hubs" | "lines">): BoardModel {
  const stationCity = stationCities(map);
  const byId = new Map(map.stations.map((s) => [s.id, s]));

  const islands: Island[] = map.cities.map((city, ci) => {
    const pts: Point[] = [
      ...map.stations.filter((s) => stationCity.get(s.id) === city.id),
      ...map.hubs.filter((h) => h.cityId === city.id),
    ];
    if (pts.length === 0) pts.push(city);
    const others: Point[] = [
      ...map.stations.filter((s) => stationCity.get(s.id) !== city.id),
      ...map.hubs.filter((h) => h.cityId !== city.id),
    ];
    // Neighbouring cities' stations can be a few units apart: keep a strait of sea between.
    const outline = islandOutline(pts, ISLAND_MARGIN, 72, 2, { points: others, gap: ISLAND_GAP });
    const b = bounds(outline);
    const rnd = seeded(97 + ci * 131);
    const trees: Island["trees"] = [];
    const fog: Island["fog"] = [];
    const area = (b.maxX - b.minX) * (b.maxY - b.minY);
    const wantTrees = Math.min(140, Math.round(area / 260));
    for (let tries = 0; trees.length < wantTrees && tries < wantTrees * 6; tries++) {
      const p = {
        x: Math.round(b.minX + rnd() * (b.maxX - b.minX)),
        y: Math.round(b.minY + rnd() * (b.maxY - b.minY)),
      };
      if (!insidePolygon(p, outline)) continue;
      // Keep trees off the pins.
      if (pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 7)) continue;
      trees.push({ x: p.x, y: p.y, r: Math.round((2.2 + rnd() * 2.6) * 10) / 10 });
    }
    // Fog puffs sit on the city's own places and stop short of a neighbour's, so the fog over
    // Noida never hides Mayur Vihar.
    const foreign: Point[] = [
      ...map.stations.filter((s) => stationCity.get(s.id) !== city.id),
      ...map.hubs.filter((h) => h.cityId !== city.id),
    ];
    const stride = Math.max(1, Math.ceil(pts.length / 60));
    for (let k = 0; k < pts.length; k += stride) {
      const q = pts[k] as Point;
      const p = { x: Math.round(q.x + (rnd() - 0.5) * 16), y: Math.round(q.y + (rnd() - 0.5) * 16) };
      const clear = Math.min(...foreign.map((f) => Math.hypot(f.x - p.x, f.y - p.y)), 99);
      const r = Math.round(Math.min(16 + rnd() * 14, clear - 4));
      if (r >= 8) fog.push({ x: p.x, y: p.y, r });
    }
    return {
      cityId: city.id,
      name: city.name,
      path: closedCurve(outline),
      outline,
      centre: centroid(pts),
      label: labelSpot(b, foreign, city.name.length * 8),
      trees,
      fog,
    };
  });

  const lines = map.lines.map((line) => {
    const pts = line.stations.flatMap((id) => {
      const s = byId.get(id);
      return s ? [{ x: s.x, y: s.y }] : [];
    });
    let length = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1] as Point;
      const b = pts[i] as Point;
      length += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return { id: line.id, colour: line.colour, d: polyline(pts), length };
  });

  const linesOf = new Map<string, string[]>();
  for (const line of map.lines) {
    for (const id of line.stations) {
      const list = linesOf.get(id) ?? [];
      if (!list.includes(line.colour)) list.push(line.colour);
      linesOf.set(id, list);
    }
  }
  const stations: StationPin[] = map.stations.map((s) => ({
    id: s.id,
    name: s.name,
    x: s.x,
    y: s.y,
    cityId: stationCity.get(s.id) ?? "",
    colour: linesOf.get(s.id)?.[0] ?? "#888888",
    interchange: (linesOf.get(s.id)?.length ?? 0) > 1,
  }));

  const landmarks = LANDMARKS.flatMap((l) => {
    const s = byId.get(l.near);
    return s ? [{ ...l, x: s.x + l.dx, y: s.y + l.dy }] : [];
  });

  const all = islands.flatMap((i) => i.outline);
  return {
    islands,
    river: openCurve([...YAMUNA]),
    riverPoints: [...YAMUNA],
    lines,
    stations,
    hubs: map.hubs.map((h) => ({ id: h.id, name: h.name, x: h.x, y: h.y, cityId: h.cityId })),
    landmarks,
    stationCity,
    box: bounds(all),
  };
}
