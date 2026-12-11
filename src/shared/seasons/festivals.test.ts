import { describe, expect, it } from "vitest";
import {
  FESTIVAL_IDS,
  FESTIVALS,
  festivalCalendar,
  festivalsOn,
  isFestivalId,
  nextFestival,
  officeDayOn,
  saleOn,
} from "./festivals";

const ids = (d: { year: number; month: number; day: number }) => festivalsOn(d).map((f) => f.festival.id);

describe("festival calendar", () => {
  it("puts every festival in every year, inside that year or the next", () => {
    for (const year of [2026, 2027, 2031, 2099, 1999]) {
      const cal = festivalCalendar(year);
      expect(cal.map((s) => s.id).sort()).toEqual([...FESTIVAL_IDS].sort());
      for (const s of cal) expect(s.start.year).toBe(year);
    }
  });

  it("has the fixed dates", () => {
    expect(ids({ year: 2027, month: 1, day: 26 })).toEqual(["republic-day"]);
    expect(ids({ year: 2027, month: 1, day: 13 })).toEqual(["lohri"]);
    expect(ids({ year: 2027, month: 1, day: 14 })).toEqual(["lohri"]);
    expect(ids({ year: 2027, month: 12, day: 25 })).toEqual(["christmas"]);
    expect(ids({ year: 2027, month: 12, day: 31 })).toEqual(["new-year"]);
    expect(ids({ year: 2028, month: 1, day: 1 })).toEqual(["new-year"]);
  });

  it("has real-ish lunar dates", () => {
    expect(ids({ year: 2027, month: 3, day: 22 })).toContain("holi");
    expect(ids({ year: 2027, month: 10, day: 29 })).toContain("diwali");
    expect(ids({ year: 2027, month: 10, day: 9 })).toContain("dussehra");
    expect(ids({ year: 2027, month: 10, day: 5 })).toEqual(expect.arrayContaining(["navratri", "durga-puja"]));
    expect(ids({ year: 2027, month: 10, day: 31 })).toContain("bhai-dooj");
    expect(ids({ year: 2026, month: 11, day: 8 })).toContain("diwali");
  });

  it("keeps the lunar festivals in their season in any year", () => {
    for (let year = 2027; year < 2060; year++) {
      const cal = festivalCalendar(year);
      const at = (id: string) => cal.find((s) => s.id === id)?.start.month;
      expect([2, 3]).toContain(at("holi"));
      expect([9, 10, 11]).toContain(at("diwali"));
      expect([10, 11]).toContain(at("gurpurab"));
    }
  });

  it("closes offices for the big days and early for others", () => {
    expect(officeDayOn({ year: 2027, month: 1, day: 26 })).toBe("holiday");
    expect(officeDayOn({ year: 2027, month: 3, day: 21 })).toBe("half-day");
    expect(officeDayOn({ year: 2027, month: 3, day: 22 })).toBe("holiday");
    expect(officeDayOn({ year: 2027, month: 10, day: 29 })).toBe("holiday");
    expect(officeDayOn({ year: 2027, month: 6, day: 10 })).toBeNull();
  });

  it("runs sales, biggest for Diwali", () => {
    expect(saleOn({ year: 2027, month: 10, day: 28 })).toBe(FESTIVALS.diwali.sale);
    expect(saleOn({ year: 2027, month: 6, day: 10 })).toBe(0);
    for (const id of FESTIVAL_IDS) expect(FESTIVALS[id].sale).toBeLessThanOrEqual(FESTIVALS.diwali.sale);
  });

  it("knows what comes next", () => {
    expect(nextFestival({ year: 2027, month: 1, day: 20 }).id).toBe("republic-day");
    expect(nextFestival({ year: 2027, month: 12, day: 31 }).id).toBe("lohri");
  });

  it("has friendly lines and no pollution doom", () => {
    for (const id of FESTIVAL_IDS) {
      const f = FESTIVALS[id];
      expect(isFestivalId(id)).toBe(true);
      expect(f.lines.length).toBeGreaterThan(1);
      for (const line of [f.greeting, ...f.lines])
        expect(line.toLowerCase()).not.toMatch(/aqi|smog|gas chamber|pollution/);
    }
  });
});
