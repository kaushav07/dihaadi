import { describe, expect, it } from "vitest";
import { closedCurve, insidePolygon, islandOutline, openCurve, polyline, seeded } from "./geometry";

describe("seeded", () => {
  it("repeats for the same seed and stays in 0..1", () => {
    const a = seeded(7);
    const b = seeded(7);
    for (let i = 0; i < 50; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("islandOutline", () => {
  const arms = [
    { x: 100, y: 100 },
    { x: 160, y: 100 },
    { x: 220, y: 100 },
    { x: 100, y: 180 },
    { x: 100, y: 260 },
  ];

  it("holds every point with room to spare", () => {
    const poly = islandOutline(arms, 20);
    expect(poly.length).toBeGreaterThanOrEqual(72);
    for (const p of arms) {
      expect(insidePolygon(p, poly)).toBe(true);
      expect(insidePolygon({ x: p.x + 8, y: p.y + 8 }, poly)).toBe(true);
    }
  });

  it("follows the arms rather than filling the corner between them", () => {
    const poly = islandOutline(arms, 20);
    expect(insidePolygon({ x: 215, y: 255 }, poly)).toBe(false);
  });

  it("makes a round island for a single place", () => {
    const poly = islandOutline([{ x: 50, y: 50 }], 30, 36, 0);
    for (const p of poly) expect(Math.hypot(p.x - 50, p.y - 50)).toBeCloseTo(30, 5);
  });
});

describe("paths", () => {
  it("closes a blob", () => {
    const d = closedCurve([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d.match(/Q/g)).toHaveLength(3);
  });
  it("draws a curve that ends on the last point", () => {
    const d = openCurve([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ]);
    expect(d.endsWith("20.0 0.0")).toBe(true);
  });
  it("draws a polyline", () => {
    expect(
      polyline([
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ]),
    ).toBe("M1.0 2.0 L3.0 4.0");
  });
});
