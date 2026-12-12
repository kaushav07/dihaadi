import { describe, expect, it } from "vitest";
import { ordinal } from "../social/weddings";
import {
  ANNOUNCE_LEAD_DAYS,
  announceLine,
  farewellGifts,
  happinessOf,
  VISIT_DAYS,
  VISIT_START,
  visitOn,
  visitPhase,
  visitsInYear,
} from "./family-visit";

describe("family visits", () => {
  it("comes once or twice a year, three days, announced three weeks ahead", () => {
    const counts = new Set<number>();
    for (const p of ["a", "b", "c", "d", "e", "f"]) {
      const visits = visitsInYear(p, 2027);
      counts.add(visits.length);
      for (const v of visits) {
        expect(ordinal(v.to) - ordinal(v.from)).toBe(VISIT_DAYS - 1);
        expect(ordinal(v.from) - ordinal(v.announced)).toBe(ANNOUNCE_LEAD_DAYS);
      }
    }
    expect([...counts].every((n) => n === 1 || n === 2)).toBe(true);
  });

  it("shows the visit from its announcement until the day after it ends, never announced before the Life", () => {
    const [v] = visitsInYear("a", 2028);
    if (!v) throw new Error("none");
    const since = { year: 2027, month: 1, day: 1 };
    const before = new Date((ordinal(v.announced) - 1) * 86_400_000);
    expect(
      visitOn("a", { year: before.getUTCFullYear(), month: before.getUTCMonth() + 1, day: before.getUTCDate() }, since)
        ?.id,
    ).not.toBe(v.id);
    expect(visitOn("a", v.announced, since)?.id).toBe(v.id);
    expect(visitOn("a", v.from, since)?.id).toBe(v.id);
    expect(visitOn("a", v.from, v.from)).toBeNull();
    expect(visitPhase(v, v.announced)).toBe("announced");
    expect(visitPhase(v, v.from)).toBe("arriving");
    expect(visitPhase(v, v.to)).toBe("staying");
    expect(announceLine(v)).toContain(v.arrival.name);
  });

  it("makes them happier with a pickup, a clean room, sights and a meal", () => {
    expect(happinessOf(VISIT_START)).toBe(0);
    const best = { ...VISIT_START, pickedUp: true, cleaned: true, seen: ["a", "b", "c", "d"], meal: true };
    expect(happinessOf(best)).toBe(100);
    expect(happinessOf({ ...VISIT_START, pickedUp: true, cleaned: true })).toBe(40);
  });

  it("leaves more money and the same ghar ka khana the happier they are", () => {
    const happy = farewellGifts(100);
    const meh = farewellGifts(20);
    expect(happy.money).toBeGreaterThan(meh.money);
    expect(happy.money % 500).toBe(0);
    expect(happy.items).toContain("ghar-ka-achaar");
    expect(happy.items).toContain("mummy-ke-ladoo");
    expect(happy.mood).toBeGreaterThan(meh.mood);
  });
});
