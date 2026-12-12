import type { NcrMap } from "../../shared/schema/map";
import type { Place } from "../../shared/travel";

type CityMap = Pick<NcrMap, "cities" | "stations" | "areas" | "hubs"> & Partial<Pick<NcrMap, "lines">>;

/**
 * Which city each station belongs to. Stations carry no city in the map data, so each takes
 * the city of the Areas and hubs it serves (most votes wins; a tie is left to its neighbours). A station no Area or hub uses
 * takes the city of the nearest such station along its metro lines (so the Airport Line stays
 * in Delhi), else the nearest city centre.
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
  const nearest = (st: { x: number; y: number }) =>
    [...map.cities].sort((a, b) => Math.hypot(a.x - st.x, a.y - st.y) - Math.hypot(b.x - st.x, b.y - st.y));
  for (const st of map.stations) {
    const v = votes.get(st.id);
    if (!v) continue;
    const top = Math.max(...v.values());
    const tied = [...v.entries()].filter(([, n]) => n === top);
    // A border station shared evenly between cities is settled by its neighbours below.
    if (tied.length === 1 && tied[0]) out.set(st.id, tied[0][0]);
  }
  // Spread outwards along the lines, one stop at a time, from the stations already placed.
  const next = new Map<string, Set<string>>();
  for (const line of map.lines ?? []) {
    line.stations.forEach((id, i) => {
      const set = next.get(id) ?? new Set<string>();
      if (i > 0) set.add(line.stations[i - 1] as string);
      if (i < line.stations.length - 1) set.add(line.stations[i + 1] as string);
      next.set(id, set);
    });
  }
  let frontier = [...out.keys()];
  while (frontier.length > 0) {
    const grown: string[] = [];
    for (const id of frontier) {
      for (const n of next.get(id) ?? []) {
        if (out.has(n)) continue;
        out.set(n, out.get(id) as string);
        grown.push(n);
      }
    }
    frontier = grown;
  }
  for (const st of map.stations) {
    const best = out.get(st.id) ?? nearest(st)[0]?.id;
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
  if (place.kind === "area") return map.areas.find((a) => a.id === place.id)?.cityId ?? null;
  return homeAreaId ? (map.areas.find((a) => a.id === homeAreaId)?.cityId ?? null) : null;
}
