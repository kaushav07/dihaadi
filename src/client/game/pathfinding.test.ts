import { describe, expect, it } from "vitest";
import { findPath, type PathGrid } from "./pathfinding";

function gridFrom(rows: string[]): PathGrid {
  return {
    width: rows[0]?.length ?? 0,
    height: rows.length,
    isBlocked: (x, y) => rows[y]?.[x] === "#",
  };
}

describe("findPath", () => {
  it("returns an empty path when already there", () => {
    expect(findPath(gridFrom(["..."]), { x: 1, y: 0 }, { x: 1, y: 0 })).toEqual([]);
  });

  it("walks around obstacles", () => {
    const g = gridFrom(["...", ".#.", "..."]);
    const path = findPath(g, { x: 0, y: 1 }, { x: 2, y: 1 });
    expect(path).toHaveLength(4);
    expect(path?.at(-1)).toEqual({ x: 2, y: 1 });
    expect(path?.every((t) => !g.isBlocked(t.x, t.y))).toBe(true);
  });

  it("stops next to a blocked target", () => {
    const g = gridFrom(["...", "..#"]);
    const path = findPath(g, { x: 0, y: 0 }, { x: 2, y: 1 });
    const last = path?.at(-1);
    expect(Math.abs((last?.x ?? 9) - 2) + Math.abs((last?.y ?? 9) - 1)).toBe(1);
  });

  it("returns null when unreachable or out of bounds", () => {
    expect(findPath(gridFrom([".#."]), { x: 0, y: 0 }, { x: 2, y: 0 })).toBeNull();
    expect(findPath(gridFrom(["..."]), { x: 0, y: 0 }, { x: 5, y: 0 })).toBeNull();
  });
});
