import { describe, expect, it } from "vitest";
import { autoDrivers, driverLine, driverName, outcomeLines } from "./auto-drivers";

describe("auto drivers", () => {
  it("fills the place and fare", () => {
    expect(driverLine(["{place}? ₹{fare} lagega."], 0, { place: "Saket", fare: 1200 })).toBe("Saket? ₹1,200 lagega.");
  });

  it("picks the same line for the same pick, wrapping round", () => {
    const list = autoDrivers.greet;
    expect(driverLine(list, list.length + 1)).toBe(driverLine(list, 1));
  });

  it("names every driver at the stand", () => {
    for (let d = 0; d < 16; d++) expect(driverName(d).length).toBeGreaterThan(0);
  });

  it("answers each outcome from its own lines", () => {
    expect(outcomeLines("refused")).toBe(autoDrivers.refused);
    expect(outcomeLines("meter-kharab")).toBe(autoDrivers.meterKharab);
    expect(outcomeLines("agreed")).toBe(autoDrivers.agreed);
  });
});
