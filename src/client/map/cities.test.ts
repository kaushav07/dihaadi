import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { placeCity, stationCities } from "./cities";

describe("stationCities", () => {
  const cities = stationCities(ncrMap);

  it("puts every station in a city", () => {
    expect(cities.size).toBe(ncrMap.stations.length);
  });

  it("knows the big ones", () => {
    expect(cities.get("rajiv-chowk")).toBe("delhi");
    expect(cities.get("cyber-city")).toBe("gurugram");
    expect(cities.get("noida-sector-18")).toBe("noida");
    expect(cities.get("pari-chowk")).toBe("greater-noida");
    expect(cities.get("escorts-mujesar")).toBe("faridabad");
    expect(cities.get("shaheed-sthal")).toBe("ghaziabad");
    // The RRTS runs on past Ghaziabad's Modinagar into Meerut's own stations.
    expect(cities.get("modinagar-north")).toBe("ghaziabad");
    for (const id of ["meerut-south", "shatabdi-nagar", "begumpul", "modipuram"]) expect(cities.get(id)).toBe("meerut");
    // No Area names these, but their lines run through Delhi.
    expect(cities.get("igi-airport")).toBe("delhi");
    expect(cities.get("dwarka-sector-21")).toBe("delhi");
  });

  it("gives every city some stations", () => {
    const used = new Set(cities.values());
    for (const c of ncrMap.cities) expect(used.has(c.id)).toBe(true);
  });
});

describe("placeCity", () => {
  const cities = stationCities(ncrMap);
  it("finds hubs, stations and Home", () => {
    expect(placeCity(ncrMap, cities, { kind: "hub", id: "cyber-city" }, null)).toBe("gurugram");
    expect(placeCity(ncrMap, cities, { kind: "station", id: "rajiv-chowk" }, null)).toBe("delhi");
    expect(placeCity(ncrMap, cities, { kind: "home" }, "noida-sector-15")).toBe("noida");
    expect(placeCity(ncrMap, cities, { kind: "home" }, null)).toBeNull();
  });
});
