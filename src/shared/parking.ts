import type { Place } from "./travel";
import { stripMarketFor, zonesAt } from "./world/zones";

/**
 * What sort of parking a place has, which sets the lot's fee: free in your own society at
 * Home, dearest in Connaught Place and at malls, a little dearer at markets, the plain
 * MCD/NDMC rate elsewhere.
 */
export type ParkingZone = "home" | "standard" | "market" | "mall" | "cp";

/** Connaught Place: the hub and the stations under and around its circles. */
const CP = new Set(["hub:connaught-place", "station:rajiv-chowk", "station:barakhambha-road", "station:janpath"]);

export function parkingZone(place: Place): ParkingZone {
  if (place.kind === "home") return "home";
  if (CP.has(`${place.kind}:${place.id}`)) return "cp";
  const zones = zonesAt(place);
  if (zones.some((z) => z.kind === "mall" && z.mall.status !== "dead")) return "mall";
  if (stripMarketFor(place.id) || zones.some((z) => z.kind === "market")) return "market";
  return "standard";
}
