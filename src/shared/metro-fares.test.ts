import { describe, expect, it } from "vitest";
import { ncrMap } from "./map";
import { hasPremium, hopMinutes, LINE_FARES, premiumFare, tableFare } from "./metro-fares";

describe("metro fare tables", () => {
  it("prices Namo Bharat from Sarai Kale Khan as NCRTC does", () => {
    expect(tableFare("namo-bharat", "sarai-kale-khan-nizamuddin", "modipuram")).toBe(210);
    expect(tableFare("namo-bharat", "anand-vihar", "sahibabad")).toBe(20);
    expect(tableFare("namo-bharat", "new-ashok-nagar", "meerut-south")).toBe(140);
  });

  it("charges half again for the premium coach, only on Namo Bharat", () => {
    expect(premiumFare("namo-bharat", "anand-vihar", "sahibabad")).toBe(30);
    expect(hasPremium("namo-bharat")).toBe(true);
    expect(hasPremium("airport-express")).toBe(false);
    expect(premiumFare("airport-express", "new-delhi", "igi-airport")).toBeNull();
  });

  it("leaves DMRC lines to the distance bands", () => {
    expect(tableFare("yellow", "rajiv-chowk", "new-delhi")).toBeNull();
    expect(hopMinutes("yellow")).toBe(2);
    expect(hopMinutes("namo-bharat")).toBeGreaterThan(2);
  });

  it("prices every station of each table line, and only real stations", () => {
    for (const [lineId, table] of Object.entries(LINE_FARES)) {
      const line = ncrMap.lines.find((l) => l.id === lineId);
      expect(line, lineId).toBeDefined();
      expect(Object.keys(table.fromOrigin).sort()).toEqual([...(line?.stations ?? [])].sort());
    }
  });
});
