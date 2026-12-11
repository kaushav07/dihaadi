import { DEFAULT_MINUTES_PER_HOP, hopMinutes, tableFare } from "./metro-fares";
import type { NcrMap } from "./schema/map";

/**
 * Metro routing on the NCR Map: the quickest trip between stations over the
 * metro lines, interchanges and walking links, with its fare and its time in
 * World Clock minutes. Pure, so client and server always agree on a route.
 */

/** World Clock minutes to ride from one station to the next (Namo Bharat and the Airport Express are quicker per km; see metro-fares.ts). */
export const MINUTES_PER_HOP = DEFAULT_MINUTES_PER_HOP;
/** World Clock minutes added for changing lines at an interchange. */
export const INTERCHANGE_MINUTES = 5;
/** World Clock minutes to walk a walking link (e.g. the Noida Sector 51 - 52 skywalk). */
export const WALKING_LINK_MINUTES = 8;
/** Map positions are on a 0-1000 grid at 1625 units per degree of latitude (see data/map/README.md). */
export const KM_PER_MAP_UNIT = 111.32 / 1625;

/**
 * Fare by distance ridden, in whole rupees, after DMRC's distance bands
 * (as revised in August 2025): up to 2 km ₹11, 2-5 km ₹21, 5-12 km ₹32,
 * 12-21 km ₹43, 21-32 km ₹54, more than 32 km ₹64. One fare covers the whole
 * trip whatever the interchanges, and walking links are free. The game uses
 * these bands on NMRC and Rapid Metro too, which in reality price their own
 * way. Namo Bharat and the Airport Express use their own fare tables
 * (metro-fares.ts), added on top for the part of a trip ridden on them.
 */
export const FARE_BANDS: readonly { upToKm: number; fare: number }[] = [
  { upToKm: 2, fare: 11 },
  { upToKm: 5, fare: 21 },
  { upToKm: 12, fare: 32 },
  { upToKm: 21, fare: 43 },
  { upToKm: 32, fare: 54 },
  { upToKm: Number.POSITIVE_INFINITY, fare: 64 },
];

/** Fare in whole rupees for a ride of `km`; nothing for not riding at all. */
export function fareForKm(km: number): number {
  if (km <= 0) return 0;
  const band = FARE_BANDS.find((b) => km <= b.upToKm);
  return band ? band.fare : 0;
}

export type RouteLeg =
  | { kind: "ride"; lineId: string; stationIds: string[] }
  | { kind: "walk"; fromStationId: string; toStationId: string };

export type MetroRoute = {
  fromStationId: string;
  toStationId: string;
  legs: RouteLeg[];
  /** Station-to-station rides, across all legs. */
  hops: number;
  /** Times the Player changes from one line to another (a walking link counts as a change). */
  interchanges: number;
  /** Distance ridden, rounded to 0.1 km. */
  distanceKm: number;
  /** Whole rupees. */
  fare: number;
  /** World Clock minutes, including interchanges and walks. */
  minutes: number;
};

type Edge = { to: string; lineId: string | null };
type Graph = Map<string, Edge[]>;

function buildGraph(map: Pick<NcrMap, "lines" | "walkingLinks">): Graph {
  const graph: Graph = new Map();
  const add = (from: string, edge: Edge) => {
    const list = graph.get(from) ?? [];
    list.push(edge);
    graph.set(from, list);
  };
  for (const line of map.lines) {
    for (let i = 1; i < line.stations.length; i++) {
      const a = line.stations[i - 1] as string;
      const b = line.stations[i] as string;
      add(a, { to: b, lineId: line.id });
      add(b, { to: a, lineId: line.id });
    }
  }
  for (const link of map.walkingLinks) {
    add(link.from, { to: link.to, lineId: null });
    add(link.to, { to: link.from, lineId: null });
  }
  return graph;
}

/** Search state: a station and how the Player got there (a line id, "walk", or "start"). */
type StateKey = string;
const key = (station: string, mode: string): StateKey => `${station}|${mode}`;

/**
 * The metro network built from map data. `route` finds the quickest trip from
 * any of the `from` stations to any of the `to` stations (several are allowed
 * because a Home or hub has more than one nearest station), or null if none.
 */
export function metroNetwork(map: Pick<NcrMap, "stations" | "lines" | "walkingLinks">) {
  const graph = buildGraph(map);
  const positions = new Map(map.stations.map((s) => [s.id, s]));

  function hopKm(a: string, b: string): number {
    const p = positions.get(a);
    const q = positions.get(b);
    if (!p || !q) return 0;
    return Math.hypot(p.x - q.x, p.y - q.y) * KM_PER_MAP_UNIT;
  }

  function route(from: string | string[], to: string | string[]): MetroRoute | null {
    const sources = [from].flat().filter((id) => graph.has(id) || positions.has(id));
    const targets = new Set([to].flat());
    if (sources.length === 0 || targets.size === 0) return null;

    // Dijkstra over (station, arrival mode). Cost is minutes, then interchanges to break ties.
    const best = new Map<StateKey, { minutes: number; changes: number }>();
    const prev = new Map<StateKey, { from: StateKey; station: string; lineId: string | null }>();
    const open: { key: StateKey; station: string; mode: string; minutes: number; changes: number }[] = [];
    for (const station of sources) {
      const k = key(station, "start");
      best.set(k, { minutes: 0, changes: 0 });
      open.push({ key: k, station, mode: "start", minutes: 0, changes: 0 });
    }
    const done = new Set<StateKey>();
    let goal: StateKey | null = null;

    while (open.length > 0) {
      let i = 0;
      for (let j = 1; j < open.length; j++) {
        const a = open[j] as (typeof open)[number];
        const b = open[i] as (typeof open)[number];
        if (a.minutes < b.minutes || (a.minutes === b.minutes && a.changes < b.changes)) i = j;
      }
      const cur = open.splice(i, 1)[0] as (typeof open)[number];
      if (done.has(cur.key)) continue;
      done.add(cur.key);
      if (targets.has(cur.station)) {
        goal = cur.key;
        break;
      }
      for (const edge of graph.get(cur.station) ?? []) {
        const mode = edge.lineId ?? "walk";
        const riding = cur.mode !== "start" && cur.mode !== "walk";
        let minutes = cur.minutes;
        let changes = cur.changes;
        if (edge.lineId === null) {
          minutes += WALKING_LINK_MINUTES;
          if (riding) changes += 1;
        } else {
          minutes += hopMinutes(edge.lineId);
          if (riding && cur.mode !== edge.lineId) {
            minutes += INTERCHANGE_MINUTES;
            changes += 1;
          }
        }
        const k = key(edge.to, mode);
        const seen = best.get(k);
        if (seen && (seen.minutes < minutes || (seen.minutes === minutes && seen.changes <= changes))) continue;
        best.set(k, { minutes, changes });
        prev.set(k, { from: cur.key, station: cur.station, lineId: edge.lineId });
        open.push({ key: k, station: edge.to, mode, minutes, changes });
      }
    }
    if (goal === null) return null;

    // Walk back to the start, then merge consecutive hops on one line into legs.
    const steps: { from: string; to: string; lineId: string | null }[] = [];
    let k: StateKey = goal;
    for (let p = prev.get(k); p; p = prev.get(k)) {
      steps.unshift({ from: p.station, to: k.split("|")[0] as string, lineId: p.lineId });
      k = p.from;
    }
    const start = k.split("|")[0] as string;
    const end = goal.split("|")[0] as string;

    const legs: RouteLeg[] = [];
    let km = 0;
    let tableKm = 0;
    for (const step of steps) {
      const last = legs[legs.length - 1];
      if (step.lineId === null) {
        legs.push({ kind: "walk", fromStationId: step.from, toStationId: step.to });
        continue;
      }
      km += hopKm(step.from, step.to);
      if (tableFare(step.lineId, step.from, step.to) !== null) tableKm += hopKm(step.from, step.to);
      if (last?.kind === "ride" && last.lineId === step.lineId) last.stationIds.push(step.to);
      else legs.push({ kind: "ride", lineId: step.lineId, stationIds: [step.from, step.to] });
    }
    let tableFares = 0;
    for (const leg of legs) {
      if (leg.kind !== "ride") continue;
      const fare = tableFare(
        leg.lineId,
        leg.stationIds[0] as string,
        leg.stationIds[leg.stationIds.length - 1] as string,
      );
      if (fare !== null) tableFares += fare;
    }
    const cost = best.get(goal) ?? { minutes: 0, changes: 0 };
    return {
      fromStationId: start,
      toStationId: end,
      legs,
      hops: steps.filter((s) => s.lineId !== null).length,
      interchanges: cost.changes,
      distanceKm: Math.round(km * 10) / 10,
      fare: fareForKm(km - tableKm) + tableFares,
      minutes: cost.minutes,
    };
  }

  return { route };
}

export type MetroNetwork = ReturnType<typeof metroNetwork>;
