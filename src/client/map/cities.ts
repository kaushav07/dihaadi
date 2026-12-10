import type { NcrMap } from "../../shared/schema/map";
import type { Place } from "../../shared/travel";

type CityMap = Pick<NcrMap, "cities" | "stations" | "areas" | "hubs">;

/**
 * Which city each station belongs to. Stations carry no city in the map data, so each takes
 * the city of the Areas and hubs it serves (most votes wins), else the nearest city centre.
 */
export function stationCities(map: CityMap): Map<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const p of [...map.areas, ...map.hubs]) {
    for (const id of p.nearestStationIds) {
      const v = votes.get(id) ?? new Map<string, number>();
      v.set(p.cityId, (v.get(p.cityId) ?? 0) + 1);
      votes.set(id, v);
    }
  }
  const out = new Map<string, string>();
  for (const st of map.stations) {
    const byDistance = [...map.cities].sort(
      (a, b) => Math.hypot(a.x - st.x, a.y - st.y) - Math.hypot(b.x - st.x, b.y - st.y),
    );
    const v = votes.get(st.id);
    let best: string | undefined;
    if (v) {
      const top = Math.max(...v.values());
      // A tie goes to whichever tied city is nearest.
      best = byDistance.find((c) => v.get(c.id) === top)?.id;
    }
    best ??= byDistance[0]?.id;
    if (best) out.set(st.id, best);
  }
  return out;
}

/** The city a place is in: a hub's own city, Home's Area's city, or the station's city. */
export function placeCity(
  map: CityMap,
  stationCity: Map<string, string>,
  place: Place,
  homeAreaId: string | null,
): string | null {
  if (place.kind === "station") return stationCity.get(place.id) ?? null;
  if (place.kind === "hub") return map.hubs.find((h) => h.id === place.id)?.cityId ?? null;
  return homeAreaId ? (map.areas.find((a) => a.id === homeAreaId)?.cityId ?? null) : null;
}
