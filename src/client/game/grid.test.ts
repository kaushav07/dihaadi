import { describe, expect, it } from "vitest";
import { integerZoom, isAdjacent, pixelToTile, tileCenter } from "./grid";

describe("grid", () => {
  it("maps pixels to tiles", () => {
    expect(pixelToTile(0, 0)).toEqual({ x: 0, y: 0 });
    expect(pixelToTile(15.9, 16)).toEqual({ x: 0, y: 1 });
    expect(pixelToTile(40, 70, 16)).toEqual({ x: 2, y: 4 });
  });

  it("round-trips tile centres", () => {
    const c = tileCenter({ x: 3, y: 2 });
    expect(c).toEqual({ x: 56, y: 40 });
    expect(pixelToTile(c.x, c.y)).toEqual({ x: 3, y: 2 });
  });

  it("treats diagonal tiles as adjacent but not two away", () => {
    expect(isAdjacent({ x: 1, y: 1 }, { x: 2, y: 2 })).toBe(true);
    expect(isAdjacent({ x: 1, y: 1 }, { x: 3, y: 1 })).toBe(false);
  });

  it("picks a whole-number zoom that fits, minimum 1", () => {
    expect(integerZoom(1920, 1080, 192, 144)).toBe(7);
    expect(integerZoom(100, 100, 192, 144)).toBe(1);
  });
});
