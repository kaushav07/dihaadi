import { describe, expect, it } from "vitest";
import { busFare, busKm, busRoutes, busRoutesAt, busTrip, findBusRoute, nextBus, stopPlace } from "./bus";
import { ncrMap } from "./map";
import { metroNetwork } from "./metro";
import { clockMinutes } from "./metro-rules";
import { placeFromKey } from "./travel";

const map = ncrMap;

describe("buses", () => {
  it("stops only at places on the map", () => {
    for (const route of busRoutes) {
      for (const key of route.stops) {
        if (key.startsWith("area:")) {
          expect(
            map.areas.some((a) => `area:${a.id}` === key),
            key,
          ).toBe(true);
          continue;
        }
        const place = placeFromKey(key);
        expect(place, `${route.number} ${key}`).not.toBeNull();
        if (place?.kind === "station")
          expect(
            map.stations.some((s) => s.id === place.id),
            key,
          ).toBe(true);
        if (place?.kind === "hub")
          expect(
            map.hubs.some((h) => h.id === place.id),
            key,
          ).toBe(true);
      }
    }
  });

  it("charges DTC fares: ₹5-15 without AC, ₹10-25 with", () => {
    expect([busFare(2, false), busFare(6, false), busFare(20, false)]).toEqual([5, 10, 15]);
    expect([busFare(2, true), busFare(6, true), busFare(10, true), busFare(20, true)]).toEqual([10, 15, 20, 25]);
  });

  it("finds the routes at a stop", () => {
    const nehruPlace = busRoutesAt({ kind: "hub", id: "nehru-place" }).map((r) => r.number);
    expect(nehruPlace.sort()).toEqual(["534", "764"]);
    expect(busRoutesAt({ kind: "home" })).toEqual([]);
  });

  it("is slower than the metro but cheaper", () => {
    const trip = busTrip(
      map,
      "534",
      { kind: "station", id: "anand-vihar" },
      { kind: "station", id: "qutab-minar" },
      600,
    );
    if (typeof trip === "string") throw new Error(trip);
    const metro = metroNetwork(map).route("anand-vihar", "qutab-minar");
    expect(trip.rideMinutes).toBeGreaterThan(metro?.minutes ?? 0);
    expect(trip.fare).toBeLessThan(metro?.fare ?? 0);
    expect(trip.fare).toBeLessThanOrEqual(25);
    expect(trip.km).toBeGreaterThan(15);
  });

  it("waits for the next bus, and none runs late at night", () => {
    const route = findBusRoute("534");
    if (!route) throw new Error("no 534");
    const morning = nextBus(map, route, 0, 3, clockMinutes("06:00"));
    expect(morning?.waitMinutes).toBe(0);
    const later = nextBus(map, route, 0, 3, clockMinutes("06:01"));
    expect(later?.waitMinutes).toBeGreaterThan(0);
    expect(later?.waitMinutes).toBeLessThanOrEqual(route.headway.offPeak);
    expect(nextBus(map, route, 0, 3, clockMinutes("23:30"))).toBeNull();
    expect(nextBus(map, route, 0, 3, clockMinutes("02:00"))).toBeNull();
    expect(nextBus(map, route, 0, 3, clockMinutes("05:30"))?.waitMinutes).toBe(30);
    expect(Number.isInteger(nextBus(map, route, 0, 3, clockMinutes("06:01") + 0.4)?.waitMinutes)).toBe(true);
    expect(busTrip(map, "534", { kind: "station", id: "ashram" }, { kind: "hub", id: "ito" }, 600)).toBe(
      "not_on_route",
    );
  });

  it("measures the same distance both ways", () => {
    const route = findBusRoute("764");
    if (!route) throw new Error("no 764");
    expect(busKm(map, route, 0, 5)).toBe(busKm(map, route, 5, 0));
  });

  it("runs route 740 from Anand Vihar past Laxmi Nagar and ITO to Uttam Nagar", () => {
    const route = findBusRoute("740");
    expect(route?.stops[0]).toBe("station:anand-vihar");
    expect(route?.stops).toContain("hub:ito");
    expect(route?.stops.at(-1)).toBe("area:uttam-nagar");
  });

  it("boards at the door of a Home on the route, and only that Home", () => {
    const home = { kind: "home" } as const;
    const ito = { kind: "hub", id: "ito" } as const;
    expect(busRoutesAt(home, "laxmi-nagar").map((r) => r.number)).toEqual(["740"]);
    const trip = busTrip(map, "740", home, ito, 600, "laxmi-nagar");
    if (typeof trip === "string") throw new Error(trip);
    expect(trip.km).toBeGreaterThan(0);
    expect(busTrip(map, "740", home, ito, 600, "rohini")).toBe("not_on_route");
    expect(stopPlace("area:laxmi-nagar", "laxmi-nagar")).toEqual(home);
    expect(stopPlace("area:laxmi-nagar", "rohini")).toBeNull();
  });
});
