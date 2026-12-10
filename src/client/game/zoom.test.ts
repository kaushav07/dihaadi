import { describe, expect, it } from "vitest";
import { UI_BOTTOM, UI_TOP } from "./constants";
import { roomZoom, streetZoom } from "./zoom";

const free = (h: number) => h - UI_TOP - UI_BOTTOM;

describe("streetZoom", () => {
  it("stays between 2 and 4", () => {
    expect(streetZoom(390, free(844))).toBe(2);
    expect(streetZoom(1440, free(900))).toBe(4);
    expect(streetZoom(2000, free(1100))).toBe(4);
  });
});

describe("roomZoom", () => {
  it("blows a small room up to fill a big desktop window", () => {
    // A 12x10 sweet shop on a 2000x1100 window: fills the height at a whole zoom.
    const z = roomZoom(2000, free(1100), 12, 10);
    expect(z).toBe(5);
    expect(11 * 16 * z).toBeLessThanOrEqual(free(1100));
    expect(11 * 16 * z).toBeGreaterThan(free(1100) * 0.8);
  });

  it("uses a whole zoom when it covers most of the space", () => {
    expect(Number.isInteger(roomZoom(1440, free(900), 16, 12))).toBe(true);
  });

  it("falls back to a fractional zoom rather than leave a big margin", () => {
    // 2.9 fits; zoom 2 would leave almost a third of the height empty.
    expect(roomZoom(1000, 16 * 11 * 2.9, 14, 10)).toBeCloseTo(2.9, 5);
  });

  it("walks rooms too big for the screen at the street's zoom", () => {
    expect(roomZoom(390, free(844), 32, 22)).toBe(streetZoom(390, free(844)));
  });

  it("never zooms out further than the street", () => {
    for (const [w, h] of [
      [390, 844],
      [1440, 900],
      [2000, 1100],
    ] as const)
      expect(roomZoom(w, free(h), 22, 16)).toBeGreaterThanOrEqual(streetZoom(w, free(h)));
  });
});
