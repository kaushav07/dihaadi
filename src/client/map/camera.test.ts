import { describe, expect, it } from "vitest";
import {
  approach,
  clampScale,
  clampToBox,
  fitBox,
  fitBoxUpTo,
  frame,
  landmarkMarkPx,
  MAX_ZOOM,
  MIN_ZOOM,
  SIZE_STEP,
  screenToWorld,
  settled,
  sizeStep,
  sizes,
  tierWithHysteresis,
  worldToScreen,
  zoomAt,
} from "./camera";

const vp = { w: 400, h: 800, top: 64, bottom: 100 };

describe("camera", () => {
  it("round-trips between screen and map", () => {
    const cam = { x: 500, y: 300, s: 1.7 };
    const p = { x: 123, y: 456 };
    const back = screenToWorld(worldToScreen(p, cam, vp), cam, vp);
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });

  it("frames a point in the middle of the clear area, between the bars", () => {
    const cam = frame({ x: 10, y: 20 }, 2, vp);
    const at = worldToScreen({ x: 10, y: 20 }, cam, vp);
    expect(at.x).toBeCloseTo(200);
    expect(at.y).toBeCloseTo(64 + (800 - 64 - 100) / 2);
  });

  it("fits a box inside the clear area", () => {
    const box = { minX: 0, minY: 0, maxX: 1000, maxY: 800 };
    const cam = fitBox(box, vp, 16);
    const tl = worldToScreen({ x: 0, y: 0 }, cam, vp);
    const br = worldToScreen({ x: 1000, y: 800 }, cam, vp);
    expect(tl.x).toBeGreaterThanOrEqual(15.9);
    expect(br.x).toBeLessThanOrEqual(384.1);
    expect(tl.y).toBeGreaterThanOrEqual(64);
    expect(br.y).toBeLessThanOrEqual(700);
  });

  it("keeps a short trip centred above the sheet when the zoom is capped", () => {
    // A trip sheet covering the lower half: a near hop must still be framed above it.
    const sheet = { ...vp, bottom: 450 };
    const box = { minX: 485, minY: 272, maxX: 574, maxY: 292 };
    const cam = fitBoxUpTo(box, sheet, 40, 2);
    expect(cam.s).toBe(2);
    const mid = worldToScreen({ x: 529.5, y: 282 }, cam, sheet);
    expect(mid.y).toBeCloseTo((sheet.top + (sheet.h - sheet.bottom)) / 2, 5);
  });

  it("zooms about the pointer", () => {
    const cam = { x: 500, y: 400, s: 1 };
    const at = { x: 100, y: 150 };
    const before = screenToWorld(at, cam, vp);
    const next = zoomAt(cam, 2, at, vp, 1);
    expect(next.s).toBe(2);
    const after = screenToWorld(at, next, vp);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps zoom and position", () => {
    expect(clampScale(100, 1)).toBe(MAX_ZOOM);
    expect(clampScale(0.01, 1)).toBe(MIN_ZOOM);
    expect(clampToBox({ x: -999, y: 2000, s: 1 }, { minX: 0, minY: 0, maxX: 100, maxY: 100 }, 10)).toEqual({
      x: -10,
      y: 110,
      s: 1,
    });
  });

  it("chases the target and settles", () => {
    let cam = { x: 0, y: 0, s: 1 };
    const target = { x: 100, y: 50, s: 4 };
    cam = approach(cam, target, 16);
    expect(cam.x).toBeGreaterThan(0);
    expect(cam.x).toBeLessThan(100);
    for (let i = 0; i < 200; i++) cam = approach(cam, target, 16);
    expect(settled(cam, target)).toBe(true);
  });
});

describe("sizes", () => {
  it("shows more labels as you zoom in", () => {
    expect(sizes(0.5).tier).toBe(0);
    expect(sizes(1.5).tier).toBe(1);
    expect(sizes(4).tier).toBe(2);
  });
  it("keeps landmarks and city names a sensible size on screen", () => {
    for (const s of [0.3, 1, 3, 10]) {
      const lm = sizes(s).landmark * 26 * s;
      expect(lm).toBeGreaterThan(9);
      expect(lm).toBeLessThan(140);
    }
  });
  it("keeps pins at least a few px on screen", () => {
    for (const s of [0.3, 1, 3, 10]) {
      const px = sizes(s).pin * 6 * s;
      expect(px).toBeGreaterThanOrEqual(2.5);
      expect(px).toBeLessThanOrEqual(9.1);
    }
  });
});

describe("tierWithHysteresis", () => {
  it("does not flip tiers for a scale hovering on a threshold", () => {
    expect(tierWithHysteresis(2.62, 1)).toBe(1);
    expect(tierWithHysteresis(2.8, 1)).toBe(2);
    expect(tierWithHysteresis(2.58, 2)).toBe(2);
    expect(tierWithHysteresis(2.4, 2)).toBe(1);
    expect(tierWithHysteresis(0.5, 2)).toBe(0);
  });
});

describe("sizeStep", () => {
  it("rounds a scale to within half a step and holds steady between steps", () => {
    for (const s of [0.3, 0.97, 1, 1.4, 2.6, 7.9]) {
      const q = sizeStep(s);
      expect(Math.abs(Math.log(q / s))).toBeLessThanOrEqual(Math.log(SIZE_STEP) / 2 + 1e-9);
    }
    expect(sizeStep(1.001)).toBe(sizeStep(1.002));
  });
});

describe("landmarkMarkPx", () => {
  it("covers the landmark art as drawn on screen, mostly above its point", () => {
    for (const s of [0.4, 1, 2.6, 6]) {
      const k = sizes(s).landmark * s;
      const m = landmarkMarkPx(s);
      expect(m.left).toBeCloseTo(15 * k);
      expect(m.top).toBeGreaterThan(m.bottom * 4);
    }
    expect(landmarkMarkPx(4).top).toBeGreaterThan(landmarkMarkPx(1).top);
  });
});
