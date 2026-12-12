import type { NcrMap } from "../../shared/schema/map";
import { malls as mallData } from "../../shared/world/zones";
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
  /** Puffs along the coast, drawn over the island's own shape for a cloud bank. */
  fog: { x: number; y: number; r: number }[];
  /** Where the "Abhi nahi gaye" lock label sits, on the island's land. */
  lock: Point;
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
  /** Small shopping-bag pins, one per mall, shown only when zoomed in. */
  malls: { id: string; name: string; x: number; y: number; status: "open" | "dying" | "dead" }[];
  stationCity: Map<string, string>;
  box: { minX: number; minY: number; maxX: number; maxY: number };
};

/** Map units of land round each place, so pins never sit on the coast. */
export const ISLAND_MARGIN = 20;
/** Map units of coast between two fog puffs on an unvisited island's rim. */
export const FOG_STEP = 13;
/** Map units of sea kept between two cities' islands. */
export const ISLAND_GAP = 12;
/**
 * Map units a fog puff keeps from another city's station or hub: a pin zoomed right out is
 * about 9 units across its middle, so the fog over Noida never laps Okhla Vihar or Jasola.
 */
export const FOG_PIN_CLEAR = 12;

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

/** A city name placed on the board: its middle and half its width, in map units. */
export type CityLabel = Point & { halfWidth: number };

/**
 * Two city names touching. Zoomed right out the names are drawn up to 1.5x (--cl), about 1.5x
 * `halfWidth` wide and 45 map units tall.
 */
export function clashes(a: CityLabel, b: CityLabel): boolean {
  return Math.abs(a.x - b.x) < (a.halfWidth + b.halfWidth) * 1.5 && Math.abs(a.y - b.y) < 48;
}

/**
 * Where a city's name goes: in the sea just below or above its island, whichever side is
 * further from the other cities' places, so Ghaziabad's name never lands on Noida.
 */
export function labelSpot(
  b: { minX: number; minY: number; maxX: number; maxY: number },
  foreign: Point[],
  halfWidth = 0,
  taken: CityLabel[] = [],
): Point {
  const cx = (b.minX + b.maxX) / 2;
  const both = [
    { x: cx, y: b.maxY + 30 },
    { x: cx, y: b.minY - 12 },
  ];
  // Never on another city's name (Noida's and Greater Noida's both wanted the sea below).
  const free = both.filter((p) => !taken.some((t) => clashes({ ...p, halfWidth }, t)));
  const spots = free.length > 0 ? free : both;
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

  const names: CityLabel[] = [];
  const shapes = map.cities.map((city) => {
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
    return { pts, outline };
  });
  const islands: Island[] = map.cities.map((city, ci) => {
    const { pts, outline } = shapes[ci] as (typeof shapes)[number];
    // Every other city's coast: a fog puff never reaches past its own state into the strait.
    const otherCoasts = shapes.flatMap((sh, k) => (k === ci ? [] : sh.outline));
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
    // The fog is a cloud bank: the island itself, under a scalloped rim of even puffs along
    // the coast. Rim puffs sit a little inland and stop short of a neighbour's places and
    // halfway across the strait, so the fog over Noida never hides Mayur Vihar or Okhla Vihar.
    const foreign: Point[] = [
      ...map.stations.filter((s) => stationCity.get(s.id) !== city.id),
      ...map.hubs.filter((h) => h.cityId !== city.id),
    ];
    const centre = centroid(pts);
    let walked = FOG_STEP;
    for (let k = 0; k < outline.length; k++) {
      const a = outline[k] as Point;
      const n = outline[(k + 1) % outline.length] as Point;
      walked += Math.hypot(n.x - a.x, n.y - a.y);
      if (walked < FOG_STEP) continue;
      walked = 0;
      const r0 = 9 + rnd() * 4;
      const d = Math.hypot(a.x - centre.x, a.y - centre.y) || 1;
      const p = { x: a.x - ((a.x - centre.x) / d) * r0 * 0.55, y: a.y - ((a.y - centre.y) / d) * r0 * 0.55 };
      const clear = Math.min(...foreign.map((f) => Math.hypot(f.x - p.x, f.y - p.y)), 99);
      const coast = Math.min(...otherCoasts.map((f) => Math.hypot(f.x - p.x, f.y - p.y)), 99);
      const r = Math.min(r0, clear - FOG_PIN_CLEAR, coast - ISLAND_GAP / 2);
      if (r >= 5) fog.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, r: Math.round(r * 10) / 10 });
    }
    // One lock label per city, on its land: the centre, or its most central place if the centre is at sea.
    const lock = insidePolygon(centre, outline)
      ? centre
      : pts.reduce((best, q) =>
          Math.hypot(q.x - centre.x, q.y - centre.y) < Math.hypot(best.x - centre.x, best.y - centre.y) ? q : best,
        );
    const halfWidth = city.name.length * 8;
    const label = labelSpot(b, foreign, halfWidth, names);
    names.push({ ...label, halfWidth });
    return {
      cityId: city.id,
      name: city.name,
      path: closedCurve(outline),
      outline,
      centre,
      lock: { x: lock.x, y: lock.y },
      label,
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
    malls: mallData.map((m) => ({ id: m.id, name: m.name, x: m.x, y: m.y, status: m.status })),
    stationCity,
    box: bounds(all),
  };
}
