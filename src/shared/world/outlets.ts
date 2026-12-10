import data from "../../../data/world/outlets.json";
import { ncrMap } from "../map";
import { type Outlet, outletsSchema } from "../schema/world";

/** Every place's Outlets, validated. Throws at load if the data is invalid. */
export const outlets = outletsSchema.parse(data);

/** The most Outlets one neighbourhood shows. */
export const MAX_OUTLETS = 16;

/**
 * The Outlets in a place's neighbourhood: its own list, or for a station without one,
 * the Outlets of the Areas and hubs it serves (Rajiv Chowk gets Connaught Place's).
 * Deduplicated by name and capped at {@link MAX_OUTLETS}.
 */
export function outletsFor(place: { kind: "area" | "hub" | "station"; id: string }): Outlet[] {
  const own = outlets[place.id];
  let list: Outlet[] = own ?? [];
  if (!own && place.kind === "station") {
    list = [...ncrMap.hubs, ...ncrMap.areas]
      .filter((p) => p.nearestStationIds.includes(place.id))
      .flatMap((p) => outlets[p.id] ?? []);
  }
  const seen = new Set<string>();
  const out: Outlet[] = [];
  for (const o of list) {
    if (seen.has(o.name)) continue;
    seen.add(o.name);
    out.push(o);
    if (out.length === MAX_OUTLETS) break;
  }
  return out;
}
