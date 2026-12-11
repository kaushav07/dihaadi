import { describe, expect, it } from "vitest";
import { ncrMap } from "./map";
import {
  FARE_BANDS,
  fareForKm,
  INTERCHANGE_MINUTES,
  KM_PER_MAP_UNIT,
  MINUTES_PER_HOP,
  metroNetwork,
  WALKING_LINK_MINUTES,
} from "./metro";

/** Stations 10 map units apart on a straight row, so every hop is the same distance. */
function station(id: string, i: number) {
  return { id, name: id, x: i * 10, y: 0 };
}

// red:  a - b - c - d
// blue:     b - e - f
// walk: d ~ g, and green: g - h
const tiny = {
  stations: ["a", "b", "c", "d", "e", "f", "g", "h"].map(station),
  lines: [
    { id: "red", name: "Red", colour: "#FF0000", operator: "X", stations: ["a", "b", "c", "d"] },
    { id: "blue", name: "Blue", colour: "#0000FF", operator: "X", stations: ["b", "e", "f"] },
    { id: "green", name: "Green", colour: "#00FF00", operator: "X", stations: ["g", "h"] },
  ],
  walkingLinks: [{ from: "d", to: "g", note: "skywalk" }],
};

describe("fareForKm", () => {
  it("charges by DMRC-style distance bands in whole rupees", () => {
    expect(fareForKm(0)).toBe(0);
    expect(fareForKm(1.5)).toBe(11);
    expect(fareForKm(2)).toBe(11);
    expect(fareForKm(2.01)).toBe(21);
    expect(fareForKm(12)).toBe(32);
    expect(fareForKm(20)).toBe(43);
    expect(fareForKm(30)).toBe(54);
    expect(fareForKm(80)).toBe(64);
  });

  it("never goes down as distance goes up", () => {
    const fares = FARE_BANDS.map((b) => b.fare);
    expect(fares).toEqual([...fares].sort((a, b) => a - b));
    for (const fare of fares) expect(Number.isInteger(fare)).toBe(true);
  });
});

describe("metroNetwork.route", () => {
  const net = metroNetwork(tiny);

  it("rides one line without an interchange", () => {
    const route = net.route("a", "d");
    expect(route).toMatchObject({
      legs: [{ kind: "ride", lineId: "red", stationIds: ["a", "b", "c", "d"] }],
      hops: 3,
      interchanges: 0,
      minutes: 3 * MINUTES_PER_HOP,
    });
    expect(route?.distanceKm).toBeCloseTo(30 * KM_PER_MAP_UNIT, 1);
    expect(route?.fare).toBe(fareForKm(30 * KM_PER_MAP_UNIT));
  });

  it("changes lines at an interchange and pays the time penalty", () => {
    const route = net.route("a", "f");
    expect(route?.legs).toEqual([
      { kind: "ride", lineId: "red", stationIds: ["a", "b"] },
      { kind: "ride", lineId: "blue", stationIds: ["b", "e", "f"] },
    ]);
    expect(route?.interchanges).toBe(1);
    expect(route?.minutes).toBe(3 * MINUTES_PER_HOP + INTERCHANGE_MINUTES);
  });

  it("walks a walking link and rides on, counting it as a change", () => {
    const route = net.route("c", "h");
    expect(route?.legs).toEqual([
      { kind: "ride", lineId: "red", stationIds: ["c", "d"] },
      { kind: "walk", fromStationId: "d", toStationId: "g" },
      { kind: "ride", lineId: "green", stationIds: ["g", "h"] },
    ]);
    expect(route?.interchanges).toBe(1);
    expect(route?.minutes).toBe(2 * MINUTES_PER_HOP + WALKING_LINK_MINUTES);
    // The walk is free: only the two rides count toward the fare.
    expect(route?.distanceKm).toBeCloseTo(20 * KM_PER_MAP_UNIT, 1);
  });

  it("is an empty, free trip from a station to itself", () => {
    expect(net.route("c", "c")).toMatchObject({ legs: [], hops: 0, fare: 0, minutes: 0 });
  });

  it("picks the quickest of several start and end stations", () => {
    const route = net.route(["a", "e"], ["d", "f"]);
    expect(route).toMatchObject({ fromStationId: "e", toStationId: "f", hops: 1 });
  });

  it("returns null when there is no way through", () => {
    const island = metroNetwork({ ...tiny, walkingLinks: [] });
    expect(island.route("a", "h")).toBeNull();
    expect(net.route("a", "nowhere")).toBeNull();
    expect(net.route("nowhere", "a")).toBeNull();
  });
});

describe("routes on the real NCR Map", () => {
  const net = metroNetwork(ncrMap);

  it("rides the Yellow Line from Rajiv Chowk to Gurugram without changing", () => {
    const route = net.route("rajiv-chowk", "millennium-city-centre-gurugram");
    expect(route?.interchanges).toBe(0);
    expect(route?.legs).toHaveLength(1);
    expect(route?.legs[0]).toMatchObject({ kind: "ride", lineId: "yellow" });
    // About 30 km in reality.
    expect(route?.distanceKm).toBeGreaterThan(20);
    expect(route?.distanceKm).toBeLessThan(40);
  });

  it("changes at least once from Dwarka to Noida Sector 142 on the Aqua Line", () => {
    const route = net.route("dwarka-sector-21", "noida-sector-142");
    expect(route).not.toBeNull();
    expect(route?.interchanges).toBeGreaterThanOrEqual(1);
    expect(route?.legs.some((l) => l.kind === "walk")).toBe(true);
    // ₹14 on the Airport Express to Dhaula Kuan (₹68 - ₹54 from New Delhi), then ₹64 by DMRC bands.
    expect(route?.fare).toBe(78);
  });

  it("charges Namo Bharat by its own table on top of the metro fare", () => {
    const rrts = net.route("sarai-kale-khan-nizamuddin", "meerut-south");
    expect(rrts?.legs).toEqual([expect.objectContaining({ kind: "ride", lineId: "namo-bharat" })]);
    expect(rrts?.fare).toBe(170);
    const mixed = net.route("rajiv-chowk", "modipuram");
    expect(mixed?.legs.some((l) => l.kind === "ride" && l.lineId === "namo-bharat")).toBe(true);
    expect(mixed?.fare).toBeGreaterThan(170);
  });

  it("reaches every station from Rajiv Chowk", () => {
    for (const station of ncrMap.stations) {
      expect(net.route("rajiv-chowk", station.id), station.id).not.toBeNull();
    }
  });
});
