import type { MetroNetwork } from "../../shared/metro";
import type { NcrMap } from "../../shared/schema/map";
import type { Outlet } from "../../shared/schema/world";
import { type LocationView, type Place, placeKey, placeStations, planTrip } from "../../shared/travel";
import type { TravelChoice } from "../bridge";

type ChoiceMap = Pick<NcrMap, "stations" | "areas" | "hubs" | "lines">;

/** "Blue Line (Vaishali branch)" → "Blue", "Rapid Metro Gurugram" stays as it is. */
export function shortLineName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+Line$/, "");
}

/** The lines at a place (a hub or Home counts its nearest stations), one chip per line name. */
export function linesAt(map: ChoiceMap, place: Place, homeAreaId: string | null): { name: string; colour: string }[] {
  const ids = homeAreaId || place.kind !== "home" ? (placeStations(map, place, homeAreaId ?? "") ?? []) : [];
  const seen = new Set<string>();
  const out: { name: string; colour: string }[] = [];
  for (const line of map.lines) {
    if (!line.stations.some((s) => ids.includes(s))) continue;
    const name = shortLineName(line.name);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, colour: line.colour });
  }
  return out;
}

export type ChoiceInput = {
  map: ChoiceMap;
  network: MetroNetwork;
  place: Place;
  name: string;
  /** Where the Player is, or null when signed out. */
  view: LocationView | null;
  homeAreaId: string | null;
  outlets: (place: { kind: "area" | "hub" | "station"; id: string }) => Outlet[];
  newCity: boolean;
};

/** Everything the trip sheet shows for a place picked on the map, with the trip there planned. */
export function buildChoice(input: ChoiceInput): TravelChoice {
  const { map, network, place, view, homeAreaId } = input;
  const here = !!view && !view.trip && placeKey(view.place) === placeKey(place);
  let plan: TravelChoice["plan"] = null;
  if (view && !view.trip && !here && homeAreaId) {
    const p = planTrip(map, network, homeAreaId, view.place, place);
    if (typeof p !== "string") {
      const names = new Map(map.lines.map((l) => [l.id, l.name]));
      plan = {
        fare: p.fare,
        minutes: p.minutes,
        interchanges: p.route.interchanges,
        hops: p.route.hops,
        lineNames: p.route.legs.flatMap((l) => (l.kind === "ride" ? [names.get(l.lineId) ?? l.lineId] : [])),
        fromStationId: p.route.fromStationId,
        toStationId: p.route.toStationId,
        from: view.place,
      };
    }
  }
  const outletPlace = place.kind === "home" ? (homeAreaId ? { kind: "area" as const, id: homeAreaId } : null) : place;
  return {
    place,
    name: input.name,
    here,
    plan,
    lines: linesAt(map, place, homeAreaId),
    outlets: outletPlace ? input.outlets(outletPlace).map((o) => o.name) : [],
    newCity: input.newCity && !here,
  };
}
