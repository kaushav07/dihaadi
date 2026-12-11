import { describe, expect, it } from "vitest";
import { ERICKSHAW_RANGE_KM, erickshawDestinations, erickshawFare, erickshawQuote } from "./erickshaw";
import { ncrMap } from "./map";
import { rideMinutes } from "./ride";

describe("e-rickshaws", () => {
  it("serve nearby places from station exits only", () => {
    const from = { kind: "station" as const, id: "laxmi-nagar" };
    const near = erickshawDestinations(ncrMap, from, "laxmi-nagar");
    expect(near.length).toBeGreaterThan(0);
    for (const d of near) expect(d.km).toBeLessThanOrEqual(ERICKSHAW_RANGE_KM);
    expect(near.some((d) => d.place.kind === "home")).toBe(true);
    expect(erickshawDestinations(ncrMap, { kind: "hub", id: "ito" }, "laxmi-nagar")).toEqual([]);
  });

  it("charge ₹10-30 a seat", () => {
    expect([erickshawFare(1), erickshawFare(2), erickshawFare(3.4)]).toEqual([10, 20, 30]);
  });

  it("wait to fill up, the same way when asked again, and are slower than an auto", () => {
    const q = erickshawQuote({ seed: "p|station:ito|2027-3-3|10", km: 2, minuteOfDay: 600 });
    expect(q).toEqual(erickshawQuote({ seed: "p|station:ito|2027-3-3|10", km: 2, minuteOfDay: 600 }));
    expect(q.seatsTaken).toBeGreaterThanOrEqual(0);
    expect(q.seatsTaken).toBeLessThan(4);
    expect(q.waitMinutes).toBeLessThanOrEqual((3 - q.seatsTaken) * 3);
    expect(q.rideMinutes).toBeGreaterThan(rideMinutes(2, "auto"));
  });
});
