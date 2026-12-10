import { describe, expect, it } from "vitest";
import { easeOutCubic, formatRupees, quadPoint } from "./juice";

describe("formatRupees", () => {
  it("groups digits the Indian way and rounds", () => {
    expect(formatRupees(1234567.4)).toBe("₹12,34,567");
  });
  it("puts the minus before the sign", () => {
    expect(formatRupees(-43)).toBe("-₹43");
  });
});

describe("quadPoint", () => {
  const a = { x: 0, y: 0 };
  const c = { x: 50, y: -100 };
  const b = { x: 100, y: 0 };
  it("starts and ends on the end points", () => {
    expect(quadPoint(0, a, c, b)).toEqual(a);
    expect(quadPoint(1, a, c, b)).toEqual(b);
  });
  it("bends towards the control point", () => {
    expect(quadPoint(0.5, a, c, b)).toEqual({ x: 50, y: -50 });
  });
});

describe("easeOutCubic", () => {
  it("is clamped to 0..1", () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
  it("runs ahead of linear", () => {
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});
