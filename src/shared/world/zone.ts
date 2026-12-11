import { addAnimals, zoneAnimalsFor } from "./animals";
import { generateMarket } from "./bazaar";
import { generateLandmark } from "./landmark";
import type { ZoneMap } from "./zone-map";
import { zoneById } from "./zones";

/** The map of a Zone (a market or a landmark) by id, or null for an unknown id. Same id, same map. */
export function generateZone(id: string): ZoneMap | null {
  const zone = zoneById(id);
  if (!zone) return null;
  const map = zone.kind === "market" ? generateMarket(zone.market) : generateLandmark(zone.landmark);
  const animals = zoneAnimalsFor(id);
  return animals ? addAnimals(map, animals, `zone:${id}`) : map;
}
