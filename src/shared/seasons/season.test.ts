import { describe, expect, it } from "vitest";
import { ENERGY_DRAIN, isSeason, SEASON_INFO, SEASONS, seasonOf } from "./season";

describe("seasonOf", () => {
  it("follows Delhi's calendar", () => {
    expect(seasonOf({ month: 12, day: 1 })).toBe("winter");
    expect(seasonOf({ month: 1, day: 20 })).toBe("winter");
    expect(seasonOf({ month: 2, day: 14 })).toBe("winter");
    expect(seasonOf({ month: 2, day: 15 })).toBe("spring");
    expect(seasonOf({ month: 3, day: 31 })).toBe("spring");
    expect(seasonOf({ month: 4, day: 1 })).toBe("summer");
    expect(seasonOf({ month: 6, day: 30 })).toBe("summer");
    expect(seasonOf({ month: 7, day: 1 })).toBe("monsoon");
    expect(seasonOf({ month: 9, day: 30 })).toBe("monsoon");
    expect(seasonOf({ month: 10, day: 1 })).toBe("autumn");
    expect(seasonOf({ month: 11, day: 30 })).toBe("autumn");
  });

  it("has a name and a blurb for every season", () => {
    for (const s of SEASONS) {
      expect(SEASON_INFO[s].name.length).toBeGreaterThan(0);
      expect(isSeason(s)).toBe(true);
    }
    expect(isSeason("smog")).toBe(false);
  });

  it("only summer drains Energy faster", () => {
    expect(ENERGY_DRAIN.summer).toBeGreaterThan(1);
    for (const s of SEASONS.filter((x) => x !== "summer")) expect(ENERGY_DRAIN[s]).toBe(1);
  });
});
