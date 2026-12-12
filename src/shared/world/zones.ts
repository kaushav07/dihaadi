import landmarkData from "../../../data/world/landmarks.json";
import mallData from "../../../data/world/malls.json";
import marketData from "../../../data/world/markets.json";
import { ncrMap } from "../map";
import { type Landmark, landmarksSchema, type Mall, type Market, mallsSchema, marketsSchema } from "../schema/world";

/** Every landmark, validated. Throws at load if the data is invalid. */
export const landmarks: Landmark[] = landmarksSchema.parse(landmarkData);
/** Every street market, validated. Throws at load if the data is invalid. */
export const markets: Market[] = marketsSchema.parse(marketData);
/** Every shopping mall, validated. Throws at load if the data is invalid. */
export const malls: Mall[] = mallsSchema.parse(mallData);

/**
 * A Zone: a market, a landmark or a mall with a map of its own, entered through a gate on the edge of
 * a street. The server never hears of it: the Player is still at the street's place.
 */
export type Zone =
  | { kind: "market"; id: string; name: string; stationId: string; market: Market }
  | { kind: "landmark"; id: string; name: string; stationId: string; landmark: Landmark }
  | { kind: "mall"; id: string; name: string; stationId: string; mall: Mall };

/** Every Zone: markets, then landmarks, then malls. */
export const zones: Zone[] = [
  ...markets.map(
    (market): Zone => ({
      kind: "market",
      id: market.id,
      name: market.name,
      stationId: market.nearestStationIds[0] as string,
      market,
    }),
  ),
  ...landmarks.map(
    (landmark): Zone => ({
      kind: "landmark",
      id: landmark.id,
      name: landmark.name,
      stationId: landmark.nearestStationIds[0] as string,
      landmark,
    }),
  ),
  ...malls.map(
    (mall): Zone => ({
      kind: "mall",
      id: mall.id,
      name: mall.name,
      stationId: mall.nearestStationIds[0] as string,
      mall,
    }),
  ),
];

const byId = new Map(zones.map((z) => [z.id, z]));

export function zoneById(id: string): Zone | undefined {
  return byId.get(id);
}

/** The most gates one street has along its bottom edge. */
export const MAX_GATES = 10;

/**
 * The market that fills a place's own street, below everything else: the first market whose
 * `placeId` is the place's id (Sarojini Nagar's at Sarojini Nagar). Places share ids across
 * kinds, so the station and the Area of the same name both get it.
 */
export function stripMarketFor(placeId: string): Market | undefined {
  return markets.find((m) => m.placeId === placeId);
}

/**
 * The Zones a street has gates to, in order: the Zones whose nearest station is this station
 * (or, for an Area or hub, its own nearest station), then landmarks that also open a gate there
 * (`gateAt`), then the markets and malls in the place's name.
 * The market already in the street is left out. At most {@link MAX_GATES}.
 */
export function zonesAt(place: { kind: "area" | "hub" | "station"; id: string }): Zone[] {
  const strip = stripMarketFor(place.id);
  let stationId: string | undefined = place.id;
  if (place.kind !== "station") {
    const list = place.kind === "hub" ? ncrMap.hubs : ncrMap.areas;
    stationId = list.find((p) => p.id === place.id)?.nearestStationIds[0];
  }
  const out: Zone[] = [];
  const add = (z: Zone) => {
    if (z.id !== strip?.id && !out.includes(z) && out.length < MAX_GATES) out.push(z);
  };
  for (const z of zones) if (z.stationId === stationId) add(z);
  for (const z of zones) if (z.kind === "landmark" && stationId && z.landmark.gateAt?.includes(stationId)) add(z);
  for (const z of zones) if (z.kind === "market" && z.market.placeId === place.id) add(z);
  for (const z of zones) if (z.kind === "mall" && z.mall.placeId === place.id) add(z);
  return out;
}
