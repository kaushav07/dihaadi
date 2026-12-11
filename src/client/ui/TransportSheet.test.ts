import { describe, expect, it } from "vitest";
import { clockMinutes } from "../../shared/metro-rules";
import { busOptions } from "./TransportSheet";

describe("bus stop board", () => {
  it("lists every stop on every route through the stop, with a fare and a wait", () => {
    const options = busOptions({ kind: "hub", id: "nehru-place" }, clockMinutes("10:00"));
    expect(new Set(options.map((o) => o.route))).toEqual(new Set(["534", "764"]));
    for (const o of options) {
      expect(o.fare).toBeGreaterThanOrEqual(5);
      expect(o.fare).toBeLessThanOrEqual(25);
      expect(o.wait).toBeGreaterThanOrEqual(0);
    }
  });

  it("is empty late at night and at Home", () => {
    expect(busOptions({ kind: "hub", id: "nehru-place" }, clockMinutes("02:00"))).toEqual([]);
    expect(busOptions({ kind: "home" }, clockMinutes("10:00"))).toEqual([]);
  });
});
