import { addAnimals, zoneAnimalsFor } from "./animals";
import { generateMarket } from "./bazaar";
import { generateLandmark } from "./landmark";
import { generateMall } from "./mall";
import type { ZoneMap } from "./zone-map";
import { zoneById } from "./zones";

/** The map of a Zone (a market, a landmark or a mall) by id, or null for an unknown id. Same id, same map. */
export function generateZone(id: string): ZoneMap | null {
  const zone = zoneById(id);
  if (!zone) return null;
  const map =
    zone.kind === "market"
      ? generateMarket(zone.market)
      : zone.kind === "mall"
        ? generateMall(zone.mall)
        : generateLandmark(zone.landmark);
  const animals = zoneAnimalsFor(id);
  return animals ? addAnimals(map, animals, `zone:${id}`) : map;
}
