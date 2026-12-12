import { busRoutesAt } from "../bus";
import { lostFrom, ROAD, reach } from "./booths";
import type { Builder, GridTile, StreetPlace } from "./neighbourhood";
import type { Rng } from "./random";
import { T } from "./tiles";

/**
 * Where a street's transport waits: a DTC bus stop where a bus route stops (stations, hubs and
 * Home areas on a route), shared e-rickshaws outside every metro station, and a petrol pump in every hub
 * and Home street. The Player uses each by facing it from below. Placed where it closes off
 * nothing, like the booths.
 */
export type TransportSpot = "bus-stop" | "erickshaw" | "fuel-pump";

/** The bus routes stopping at a street's place; a Home street's are those through its Area. */
export function streetBusRoutes(place: StreetPlace) {
  return place.kind === "area"
    ? busRoutesAt({ kind: "home" }, place.id)
    : busRoutesAt({ kind: place.kind, id: place.id });
}

const SPOTS: Record<TransportSpot, { tiles: number[]; sign: (place: StreetPlace) => string }> = {
  "bus-stop": {
    tiles: [T.busStop],
    sign: (place) => {
      const numbers = streetBusRoutes(place).map((r) => r.number);
      return `DTC Bus Stop. Routes ${numbers.join(", ")}. Bus aayegi. Kab? Board pe likha hai, padh lo.`;
    },
  },
  erickshaw: {
    tiles: [T.eRickshaw, T.eRickshawBack],
    sign: () => "E-rickshaw stand. 'Sector! Market! Das rupaye!' Chaar sawari ke bina nahi chalega.",
  },
  "fuel-pump": {
    tiles: [T.fuelPump, T.fuelBoard],
    sign: () => "Petrol pump. Petrol, CNG, hawa free. PUC centre bhi yahin hai.",
  },
};

/** The kinds of transport spot a place's street gets. */
export function transportSpotsFor(place: StreetPlace): TransportSpot[] {
  const out: TransportSpot[] = [];
  if (streetBusRoutes(place).length > 0) out.push("bus-stop");
  if (place.kind === "station") out.push("erickshaw");
  else out.push("fuel-pump");
  return out;
}

/** True if this tile is one the Player uses for `spot`. */
export function isSpotTile(spot: TransportSpot, tile: number): boolean {
  return SPOTS[spot].tiles.includes(tile);
}

/**
 * Puts each spot the place gets on open ground, nearest the spawn first, never on the road, and
 * only where every tile that was reachable stays reachable bar its own and the tile in front can
 * be walked up to. Returns the spots placed.
 */
export function addTransportSpots(b: Builder, place: StreetPlace, spawn: GridTile, rng: Rng): TransportSpot[] {
  const placed: TransportSpot[] = [];
  for (const spot of transportSpotsFor(place)) {
    const { tiles, sign } = SPOTS[spot];
    const w = tiles.length;
    const before = reach(b, spawn, new Set());
    const spots: GridTile[] = [];
    for (let y = 2; y < b.height - 2; y++) for (let x = 1; x < b.width - w; x++) spots.push({ x, y });
    const order = rng
      .shuffle(spots)
      .sort(
        (p, q) =>
          Math.abs(p.x - spawn.x) + Math.abs(p.y - spawn.y) - (Math.abs(q.x - spawn.x) + Math.abs(q.y - spawn.y)),
      );
    for (const { x, y } of order) {
      if (Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 4) continue;
      const row = Array.from({ length: w }, (_, i) => ({ x: x + i, y }));
      if (!row.every((t) => b.isFree(t.x, t.y) && b.isFree(t.x, t.y + 1))) continue;
      if (row.some((t) => ROAD.has(b.ground[b.i(t.x, t.y)] as number))) continue;
      if (!before.has(b.i(x, y + 1))) continue;
      const own = new Set(row.map((t) => b.i(t.x, t.y)));
      if (lostFrom(before, reach(b, spawn, own)) > own.size) continue;
      const text = sign(place);
      row.forEach((t, i) => {
        b.overlay(t.x, t.y, tiles[i] as number, true);
        b.sign(t.x, t.y, text);
      });
      b.reserve(x, y + 1);
      placed.push(spot);
      break;
    }
  }
  return placed;
}
