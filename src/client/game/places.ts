import { ncrMap } from "../../shared/map";
import { stationNoun } from "../../shared/rrts";
import type { Place } from "../../shared/travel";

const stations = new Map(ncrMap.stations.map((s) => [s.id, s]));
const hubs = new Map(ncrMap.hubs.map((h) => [h.id, h]));
const areas = new Map(ncrMap.areas.map((a) => [a.id, a]));

/** The " metro station" (or " Namo Bharat station") ending of a station's display name, to drop it. */
export const STATION_SUFFIX = / (metro|Namo Bharat) station$/;

/** A place's display name. */
export function placeName(place: Place, homeAreaId: string | null): string {
  if (place.kind === "station") return `${stations.get(place.id)?.name ?? place.id} ${stationNoun(place.id)}`;
  if (place.kind === "hub") return hubs.get(place.id)?.name ?? place.id;
  if (place.kind === "area") return areas.get(place.id)?.name ?? place.id;
  const area = homeAreaId ? areas.get(homeAreaId) : undefined;
  return area ? `Home (${area.name})` : "Home";
}

/**
 * A place's position on the 0-1000 map grid. Areas have no position of their
 * own, so Home (or a visited Area) is drawn just beside its first nearest station.
 */
export function placePoint(place: Place, homeAreaId: string | null): { x: number; y: number } | null {
  if (place.kind === "station") return stations.get(place.id) ?? null;
  if (place.kind === "hub") return hubs.get(place.id) ?? null;
  const areaId = place.kind === "area" ? place.id : homeAreaId;
  const stationId = areaId ? areas.get(areaId)?.nearestStationIds[0] : undefined;
  const station = stationId ? stations.get(stationId) : undefined;
  return station ? { x: station.x + 6, y: station.y + 6 } : null;
}
