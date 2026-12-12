import { describe, expect, it } from "vitest";
import { UI_BOTTOM, UI_TOP } from "./constants";
import { coverZoom, roomFit, streetZoom } from "./zoom";

const free = (h: number) => h - UI_TOP - UI_BOTTOM;

describe("streetZoom", () => {
  it("stays between 2 and 4", () => {
    expect(streetZoom(390, free(844))).toBe(2);
    expect(streetZoom(1440, free(900))).toBe(4);
    expect(streetZoom(2000, free(1100))).toBe(4);
  });
});

describe("coverZoom", () => {
  it("fills the play area in both directions", () => {
    for (const [w, h] of [
      [390, 844],
      [1440, 900],
      [2560, 1600],
      [800, 1280],
    ] as const)
      for (const [rw, rh] of [
        [12, 10],
        [22, 16],
        [9, 14],
      ] as const) {
        const z = coverZoom(w, free(h), rw, rh);
        expect(rw * 16 * z).toBeGreaterThanOrEqual(w - 1e-6);
        expect(rh * 16 * z).toBeGreaterThanOrEqual(free(h) - 1e-6);
      }
  });
});

describe("roomFit", () => {
  const screens = [
    [390, 844],
    [1440, 900],
    [1680, 1050],
    [2560, 1600],
    [800, 1280],
  ] as const;

  it("pads a room to a wide screen's shape so it covers it with nothing cropped away", () => {
    for (const [w, h] of screens.filter(([w, h]) => w > h)) {
      const { zoom, padW, padH } = roomFit(w, free(h), 16, 12);
      const rw = (16 + padW) * 16 * zoom;
      const rh = (12 + padH) * 16 * zoom;
      // Covers the play area, and the extra beyond it is under a tile either way.
      expect(rw).toBeGreaterThanOrEqual(w - 1e-6);
      expect(rh).toBeGreaterThanOrEqual(free(h) - 1e-6);
      expect(rw - w).toBeLessThan(16 * zoom + 1e-6);
      expect(rh - free(h)).toBeLessThan(16 * zoom + 1e-6);
    }
  });

  it("adds nothing to a room already bigger than the screen", () => {
    expect(roomFit(390, free(844), 40, 60)).toMatchObject({ padW: 0, padH: 0, zoom: streetZoom(390, free(844)) });
  });

  it("only pads the side that is short", () => {
    const { padW, padH } = roomFit(1440, free(900), 12, 10);
    expect(padH).toBe(0);
    expect(padW).toBeGreaterThan(0);
    const tall = roomFit(390, free(844), 12, 10);
    expect(tall.padW).toBe(0);
    expect(tall.padH).toBeGreaterThan(0);
  });
});

describe("roomFit on a narrow phone", () => {
  it("keeps the whole room in view, running the floor on below it", () => {
    // The Home room (12 x 9) on a 390 x 844 phone: the laptop sits in column 10.
    const { zoom, padW, padH } = roomFit(390, free(844), 12, 9);
    expect(padW).toBe(0);
    expect(padH).toBeGreaterThan(5);
    expect(390 / (zoom * 16)).toBeGreaterThanOrEqual(12 - 1e-6);
    expect((9 + padH) * 16 * zoom).toBeGreaterThanOrEqual(free(844) - 1e-6);
  });

  it("still pads at most half the room where that crops nothing", () => {
    const { padH } = roomFit(390, free(640), 12, 10);
    expect(padH).toBeLessThanOrEqual(5);
  });
});
