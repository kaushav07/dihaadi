import { describe, expect, it } from "vitest";
import { type PlanStatus, planById } from "../../../shared/social/plans";
import type { FriendsState } from "../../net/social";
import { calendarPlans, monthGrid } from "./CalendarApp";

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

describe("calendarPlans", () => {
  const plan = (id: string, status: PlanStatus, open = true): FriendsState["plans"][number] => {
    const p = planById(id);
    if (!p) throw new Error(id);
    return { ...p, status, open };
  };

  it("puts friends' plans on the Calendar with their day, time and place, soonest first", () => {
    // Saturday 6 March 2027: CP momos is a Saturday plan, Sector 18 a Sunday one.
    const list = calendarPlans([plan("sector-18@2027-3-6", "none"), plan("cp-momos@2027-3-6", "accepted")], 2027, 3);
    expect(list.map((e) => e.day)).toEqual([6, 7]);
    expect(list[0]).toMatchObject({ date: "Sat 6 Mar", place: "Connaught Place", status: "accepted" });
    expect(list[0]?.when).toMatch(/^Saturday \d\d:00-\d\d:00$/);
    expect(list[1]).toMatchObject({ date: "Sun 7 Mar", place: "Noida Sector 18" });
    expect(list[0]?.friend).not.toBe("");
  });

  it("drops plans that are over unless kept, and leaves the day off for another month", () => {
    const list = calendarPlans(
      [plan("cp-momos@2027-3-6", "none", false), plan("sector-18@2027-3-27", "done", false)],
      2027,
      4,
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.day).toBeNull();
  });

  it("leaves skipped plans off the Calendar", () => {
    const list = calendarPlans([plan("cp-momos@2027-3-6", "skipped"), plan("sector-18@2027-3-6", "accepted")], 2027, 3);
    expect(list.map((e) => e.place)).toEqual(["Noida Sector 18"]);
  });
});
