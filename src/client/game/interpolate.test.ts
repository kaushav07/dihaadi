import { describe, expect, it } from "vitest";
import { approach, pointAlong, SNAP_DISTANCE } from "./interpolate";

describe("approach", () => {
  it("glides part of the way each frame and gets closer over time", () => {
    const start = { x: 0, y: 0 };
    const target = { x: 16, y: 0 };
    const a = approach(start, target, 16);
    expect(a.x).toBeGreaterThan(0);
    expect(a.x).toBeLessThan(16);
    const b = approach(a, target, 16);
    expect(b.x).toBeGreaterThan(a.x);
  });

  it("covers the same ground at any frame rate", () => {
    let fast = { x: 0, y: 0 };
    for (let i = 0; i < 4; i++) fast = approach(fast, { x: 20, y: 0 }, 25);
    const slow = approach({ x: 0, y: 0 }, { x: 20, y: 0 }, 100);
    expect(fast.x).toBeCloseTo(slow.x, 5);
  });

  it("snaps when far away or already there", () => {
    expect(approach({ x: 0, y: 0 }, { x: SNAP_DISTANCE + 1, y: 0 }, 16)).toEqual({ x: SNAP_DISTANCE + 1, y: 0 });
    expect(approach({ x: 5, y: 5 }, { x: 5.05, y: 5 }, 16)).toEqual({ x: 5.05, y: 5 });
  });
});

describe("pointAlong", () => {
  const route = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 30 },
  ];

  it("walks the polyline by length", () => {
    expect(pointAlong(route, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(route, 0.25)).toEqual({ x: 10, y: 0 });
    expect(pointAlong(route, 0.5)).toEqual({ x: 10, y: 10 });
    expect(pointAlong(route, 1)).toEqual({ x: 10, y: 30 });
  });

  it("clamps t and copes with one point", () => {
    expect(pointAlong(route, 2)).toEqual({ x: 10, y: 30 });
    expect(pointAlong(route, -1)).toEqual({ x: 0, y: 0 });
    expect(pointAlong([{ x: 3, y: 4 }], 0.5)).toEqual({ x: 3, y: 4 });
  });
});
