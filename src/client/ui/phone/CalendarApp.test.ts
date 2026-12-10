import { describe, expect, it } from "vitest";
import { monthGrid } from "./CalendarApp";

describe("monthGrid", () => {
  it("lays a month out Monday first", () => {
    // 1 March 2027 is a Monday.
    const rows = monthGrid(2027, 3);
    expect(rows[0]?.[0]).toBe(1);
    expect(rows.flat().filter((d) => d !== null)).toHaveLength(31);
    expect(rows.every((r) => r.length === 7)).toBe(true);
  });

  it("pads before the 1st", () => {
    // 1 January 2027 is a Friday: four blanks first.
    expect(monthGrid(2027, 1)[0]).toEqual([null, null, null, null, 1, 2, 3]);
  });
});
