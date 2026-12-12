import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { DISTRICTS, districtAt, districtOf } from "./district";

describe("districtOf", () => {
  it("knows Old Delhi, Lutyens' Delhi and East Delhi by name", () => {
    expect(districtOf({ kind: "station", id: "chandni-chowk" })).toBe("old-delhi");
    expect(districtOf({ kind: "hub", id: "chandni-chowk" })).toBe("old-delhi");
    expect(districtOf({ kind: "station", id: "jama-masjid" })).toBe("old-delhi");
    expect(districtOf({ kind: "station", id: "rajiv-chowk" })).toBe("lutyens");
    expect(districtOf({ kind: "hub", id: "connaught-place" })).toBe("lutyens");
    expect(districtOf({ kind: "station", id: "khan-market" })).toBe("lutyens");
    expect(districtOf({ kind: "area", id: "laxmi-nagar" })).toBe("east-delhi");
    expect(districtOf({ kind: "hub", id: "ito" })).toBe("east-delhi");
  });

  it("builds Lutyens' bungalow lanes for its residential Areas", () => {
    expect(districtOf({ kind: "area", id: "lodhi-colony" })).toBe("lutyens");
    expect(districtOf({ kind: "area", id: "chanakyapuri" })).toBe("lutyens");
  });

  it("uses the city outside Delhi", () => {
    expect(districtOf({ kind: "hub", id: "cyber-city" })).toBe("gurugram");
    expect(districtOf({ kind: "area", id: "gurugram-dlf-phase-1" })).toBe("gurugram");
    expect(districtOf({ kind: "area", id: "noida-sector-15" })).toBe("noida");
    expect(districtOf({ kind: "hub", id: "knowledge-park" })).toBe("greater-noida");
    expect(districtOf({ kind: "area", id: "ghaziabad-vaishali" })).toBe("ghaziabad");
    expect(districtOf({ kind: "area", id: "faridabad-sector-15" })).toBe("faridabad");
  });

  it("places stations by where they are on the map", () => {
    expect(districtOf({ kind: "station", id: "dwarka-sector-21" })).toBe("dwarka");
    expect(districtOf({ kind: "station", id: "cyber-city" })).toBe("gurugram");
    expect(districtOf({ kind: "station", id: "noida-sector-62" })).toBe("noida");
    expect(districtOf({ kind: "station", id: "pari-chowk" })).toBe("greater-noida");
    expect(districtOf({ kind: "station", id: "bata-chowk" })).toBe("faridabad");
    expect(districtOf({ kind: "station", id: "shaheed-sthal" })).toBe("ghaziabad");
    expect(districtOf({ kind: "station", id: "preet-vihar" })).toBe("east-delhi");
    expect(districtOf({ kind: "station", id: "hauz-khas" })).toBe("south-delhi");
    expect(districtAt(0, 0)).toBe("south-delhi");
  });

  it("falls back to a Delhi colony for unknown places", () => {
    expect(districtOf({ kind: "area", id: "nowhere" })).toBe("south-delhi");
    expect(districtOf({ kind: "station", id: "nowhere" })).toBe("south-delhi");
  });

  it("gives every district at least one place on the map", () => {
    const seen = new Set([
      ...ncrMap.areas.map((a) => districtOf({ kind: "area", id: a.id })),
      ...ncrMap.hubs.map((h) => districtOf({ kind: "hub", id: h.id })),
      ...ncrMap.stations.map((s) => districtOf({ kind: "station", id: s.id })),
    ]);
    expect([...seen].sort()).toEqual([...DISTRICTS].sort());
  });
});
