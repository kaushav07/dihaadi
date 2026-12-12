import { describe, expect, it } from "vitest";
import { buyFund, FUND_IDS, fundNav, holdingValue, monthlyDrift, unitsFor, worth } from "./funds";
import { navOf } from "./invest";
import { addMonths } from "./months";

/** The yearly return a series made over `years`, as a fraction. */
function cagr(id: (typeof FUND_IDS)[number], years: number): number {
  const end = addMonths("2027-01", years * 12);
  return (fundNav(id, end) / fundNav(id, "2027-01")) ** (1 / years) - 1;
}

/** Months the NAV fell, over `years`. */
function downMonths(id: (typeof FUND_IDS)[number], years: number): number {
  let down = 0;
  for (let i = 0; i < years * 12; i++) {
    const m = addMonths("2027-01", i);
    if (fundNav(id, addMonths(m, 1)) < fundNav(id, m)) down++;
  }
  return down;
}

describe("mutual funds", () => {
  it("keeps the index fund on its original NAV", () => {
    expect(fundNav("index", "2029-07")).toBe(navOf("2029-07"));
  });

  it("is deterministic: the same NAV for everyone, every time", () => {
    for (const id of FUND_IDS) expect(fundNav(id, "2031-03")).toBe(fundNav(id, "2031-03"));
  });

  it("returns about what each fund is built around over twenty years", () => {
    expect(cagr("index", 20)).toBeGreaterThan(0.08);
    expect(cagr("index", 20)).toBeLessThan(0.16);
    expect(cagr("large-cap", 20)).toBeGreaterThan(0.07);
    expect(cagr("large-cap", 20)).toBeLessThan(0.15);
    expect(cagr("flexi-cap", 20)).toBeGreaterThan(0.08);
    expect(cagr("flexi-cap", 20)).toBeLessThan(0.18);
    expect(cagr("debt", 20)).toBeGreaterThan(0.06);
    expect(cagr("debt", 20)).toBeLessThan(0.08);
  });

  it("lets equity funds fall in some months and keeps debt steady", () => {
    expect(downMonths("flexi-cap", 10)).toBeGreaterThan(10);
    expect(downMonths("large-cap", 10)).toBeGreaterThan(5);
    expect(downMonths("debt", 10)).toBeLessThan(5);
  });

  it("compounds the monthly drift to the yearly figure", () => {
    expect((1 + monthlyDrift(12)) ** 12).toBeCloseTo(1.12, 10);
  });
});

describe("units and rounding", () => {
  it("never pays back more than was put in, in the same month", () => {
    for (const id of FUND_IDS)
      for (let i = 0; i < 60; i++) {
        const month = addMonths("2027-01", i);
        for (const amount of [1_000, 1_234, 4_999, 25_000, 99_999]) {
          const h = buyFund(null, id, amount, month);
          expect(holdingValue(h, id, month)).toBeLessThanOrEqual(amount);
          // …and loses at most a rupee to the four-decimal units.
          expect(amount - holdingValue(h, id, month)).toBeLessThanOrEqual(1);
        }
      }
  });

  it("rounds units and value down", () => {
    expect(unitsFor(1_000, 3)).toBe(333.3333);
    expect(worth(333.3333, 3)).toBe(999);
    expect(worth(50, 100)).toBe(5_000);
  });

  it("adds a lump sum to a running SIP", () => {
    const sip = { monthly: 2_000, units: 10, invested: 1_000, active: true };
    const after = buyFund(sip, "index", 5_000, "2027-01");
    expect(after).toEqual({ monthly: 2_000, units: 60, invested: 6_000, active: true });
  });
});
