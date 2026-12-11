import { describe, expect, it } from "vitest";
import { busRoutes } from "../bus";
import { ncrMap } from "../map";
import { placeFromKey } from "../travel";
import { generateNeighbourhood, reachableFrom, type StreetPlace } from "./neighbourhood";
import { T } from "./tiles";
import { isSpotTile, streetBusRoutes, transportSpotsFor } from "./transport-spots";

const places: StreetPlace[] = [
  ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
  ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
  ...ncrMap.stations.map((s) => ({ kind: "station" as const, id: s.id })),
];

describe("transport spots", () => {
  it("puts a usable e-rickshaw at every station and a petrol pump in every other street", () => {
    for (const place of places) {
      const hood = generateNeighbourhood(place);
      const reach = reachableFrom(hood, hood.spawn);
      for (const spot of transportSpotsFor(place)) {
        const at = hood.deco.findIndex((t) => isSpotTile(spot, t));
        expect(at, `${place.kind}:${place.id} ${spot}`).toBeGreaterThanOrEqual(0);
        const front = at + hood.width;
        expect(reach.has(front), `${place.kind}:${place.id} ${spot} front`).toBe(true);
      }
    }
  });

  it("puts a bus stop at every stop of every route", () => {
    for (const route of busRoutes) {
      for (const key of route.stops) {
        const [kind, id] = key.split(":");
        const place = kind === "area" ? { kind: "area" as const, id: id as string } : placeFromKey(key);
        if (!place || place.kind === "home") throw new Error(key);
        expect(transportSpotsFor(place)).toContain("bus-stop");
        expect(generateNeighbourhood(place).deco, key).toContain(T.busStop);
      }
    }
  });

  it("gives Home streets on a route a bus stop, and others none", () => {
    expect(streetBusRoutes({ kind: "area", id: "laxmi-nagar" }).map((r) => r.number)).toContain("740");
    expect(streetBusRoutes({ kind: "area", id: "rohini" })).toEqual([]);
  });
});
