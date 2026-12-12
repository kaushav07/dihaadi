import { describe, expect, it } from "vitest";
import {
  approach,
  PATH_SNAP_DISTANCE,
  PATH_WALK_SPEED,
  pathLength,
  pointAlong,
  SNAP_DISTANCE,
  walkAlong,
} from "./interpolate";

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

describe("walkAlong", () => {
  const L = [
    { x: 32, y: 0 },
    { x: 32, y: 32 },
  ];

  it("walks the path's turns at walking pace, not straight across", () => {
    const { at, queue, moved } = walkAlong({ x: 0, y: 0 }, L, 100);
    expect(at.y).toBe(0);
    expect(at.x).toBeCloseTo(PATH_WALK_SPEED * 100, 5);
    expect(queue).toHaveLength(2);
    expect(moved?.x).toBeGreaterThan(0);
  });

  it("turns the corner when the step carries past it", () => {
    const ms = (32 + 8) / PATH_WALK_SPEED;
    const { at, queue, moved } = walkAlong({ x: 0, y: 0 }, L, ms);
    expect(at.x).toBeCloseTo(32, 5);
    expect(at.y).toBeCloseTo(8, 5);
    expect(queue).toEqual([{ x: 32, y: 32 }]);
    expect(moved?.y).toBeGreaterThan(0);
  });

  it("covers the same ground at any frame rate", () => {
    let fast = { at: { x: 0, y: 0 }, queue: L };
    for (let i = 0; i < 10; i++) fast = walkAlong(fast.at, fast.queue, 16);
    const slow = walkAlong({ x: 0, y: 0 }, L, 160);
    expect(fast.at.x).toBeCloseTo(slow.at.x, 5);
    expect(fast.at.y).toBeCloseTo(slow.at.y, 5);
  });

  it("stops at the end and reports no movement once there", () => {
    const done = walkAlong({ x: 0, y: 0 }, L, 10_000);
    expect(done.at).toEqual({ x: 32, y: 32 });
    expect(done.queue).toEqual([]);
    expect(walkAlong(done.at, done.queue, 16).moved).toBeNull();
  });

  it("hurries when far behind, so the lag does not grow", () => {
    const far = [{ x: 200, y: 0 }];
    expect(walkAlong({ x: 0, y: 0 }, far, 100).at.x).toBeGreaterThan(PATH_WALK_SPEED * 100);
  });

  it("jumps to the end of a path too long to walk", () => {
    const away = [{ x: PATH_SNAP_DISTANCE + 50, y: 0 }];
    expect(walkAlong({ x: 0, y: 0 }, away, 16).at).toEqual({ x: PATH_SNAP_DISTANCE + 50, y: 0 });
  });

  it("measures a path through its points", () => {
    expect(pathLength({ x: 0, y: 0 }, L)).toBe(64);
  });
});
