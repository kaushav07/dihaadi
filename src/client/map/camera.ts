import type { Point } from "./geometry";

/**
 * The map camera: which map point sits at the screen centre and how many screen px one
 * map unit takes. `top` and `bottom` are the screen px the top bar and the tab bar (or the
 * trip sheet) cover, so framing keeps places in the clear part of the screen. Pure.
 */
export type Camera = { x: number; y: number; s: number };
export type Viewport = { w: number; h: number; top: number; bottom: number };

/** Scale limits, in screen px per map unit, relative to the scale that fits the whole NCR. */
export const MIN_ZOOM = 0.7;
export const MAX_ZOOM = 9;

export function worldToScreen(p: Point, cam: Camera, vp: Viewport): Point {
  return { x: (p.x - cam.x) * cam.s + vp.w / 2, y: (p.y - cam.y) * cam.s + vp.h / 2 };
}

export function screenToWorld(p: Point, cam: Camera, vp: Viewport): Point {
  return { x: (p.x - vp.w / 2) / cam.s + cam.x, y: (p.y - vp.h / 2) / cam.s + cam.y };
}

/** A camera with `p` in the middle of the clear part of the screen at scale `s`. */
export function frame(p: Point, s: number, vp: Viewport): Camera {
  return { x: p.x, y: p.y - (vp.top - vp.bottom) / 2 / s, s };
}

/** The camera that shows a whole box, with `pad` screen px round it. */
export function fitBox(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  vp: Viewport,
  pad = 16,
): Camera {
  const bw = Math.max(1, box.maxX - box.minX);
  const bh = Math.max(1, box.maxY - box.minY);
  const clearH = Math.max(1, vp.h - vp.top - vp.bottom);
  const s = Math.min(Math.max(1, vp.w - pad * 2) / bw, Math.max(1, clearH - pad * 2) / bh);
  return frame({ x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, s, vp);
}

/** Like fitBox, but never closer than `maxS`: the box stays centred in the clear part either way. */
export function fitBoxUpTo(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  vp: Viewport,
  pad: number,
  maxS: number,
): Camera {
  const s = Math.min(fitBox(box, vp, pad).s, maxS);
  return frame({ x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, s, vp);
}

export function clampScale(s: number, fitScale: number): number {
  return Math.min(fitScale * MAX_ZOOM, Math.max(fitScale * MIN_ZOOM, s));
}

/** Zoom by `factor` about a screen point, which stays over the same map point. */
export function zoomAt(cam: Camera, factor: number, at: Point, vp: Viewport, fitScale: number): Camera {
  const s = clampScale(cam.s * factor, fitScale);
  const before = screenToWorld(at, cam, vp);
  const after = screenToWorld(at, { ...cam, s }, vp);
  return { x: cam.x + before.x - after.x, y: cam.y + before.y - after.y, s };
}

/** Keeps the camera's centre over the map box, with a margin, so the map cannot be lost. */
export function clampToBox(
  cam: Camera,
  box: { minX: number; minY: number; maxX: number; maxY: number },
  margin = 80,
): Camera {
  return {
    s: cam.s,
    x: Math.min(box.maxX + margin, Math.max(box.minX - margin, cam.x)),
    y: Math.min(box.maxY + margin, Math.max(box.minY - margin, cam.y)),
  };
}

/**
 * One frame of a springy chase from `cam` to `target`: framerate-independent exponential
 * approach. Scale eases in log space, so zooming in and out feel the same.
 */
export function approach(cam: Camera, target: Camera, dtMs: number, rate = 9): Camera {
  const t = 1 - Math.exp((-rate * Math.min(100, Math.max(0, dtMs))) / 1000);
  const ls = Math.log(cam.s) + (Math.log(target.s) - Math.log(cam.s)) * t;
  return { x: cam.x + (target.x - cam.x) * t, y: cam.y + (target.y - cam.y) * t, s: Math.exp(ls) };
}

/** Close enough that the camera can stop chasing. */
export function settled(a: Camera, b: Camera): boolean {
  return Math.abs(a.x - b.x) * a.s < 0.3 && Math.abs(a.y - b.y) * a.s < 0.3 && Math.abs(a.s / b.s - 1) < 0.002;
}

/**
 * Sizes that keep the map readable at any zoom, in map units: pins and labels grow a little
 * as you zoom in but never vanish when zoomed out, and lines stay chunky. `tier` says which
 * labels show: 0 cities only, 1 interchanges and hubs too, 2 every station.
 */
export function sizes(s: number): {
  pin: number;
  label: number;
  line: number;
  landmark: number;
  city: number;
  tier: 0 | 1 | 2;
} {
  const pinPx = Math.min(9, Math.max(2.6, 1.9 * s));
  const linePx = Math.min(10, Math.max(2.6, 1.7 * s));
  return {
    // Pins are drawn at radius 6, so this is their scale.
    pin: pinPx / 6 / s,
    // Labels are drawn at 12px, so this keeps them 12px on screen.
    label: 1 / s,
    line: linePx / s,
    // Landmarks and city names are drawn in map units; these keep them from shrinking to
    // specks zoomed out or filling the screen zoomed in.
    landmark: Math.min(1.4, Math.max(0.5, 1.2 / s)),
    city: Math.min(1.5, Math.max(0.4, 1 / s)),
    tier: s >= 2.6 ? 2 : s >= 1.25 ? 1 : 0,
  };
}

/** How far apart (as a ratio) the zoom steps are that pin and label sizes are worked out for. */
export const SIZE_STEP = 1.05;

/**
 * The scale `s` rounded to the nearest size step. Changing the size variables restyles every
 * pin and label on the board (tens of milliseconds), so they follow the zoom in small steps
 * rather than every frame; a 5% step is too small to see.
 */
/**
 * Room the Home pin (a 24x32 teardrop above its point, drawn 1.3x a pin) and the "Home" name
 * under it take on screen at scale `s`, in px round the point: labels keep out of it.
 */
export function homeMarkPx(s: number): { left: number; top: number; right: number; bottom: number } {
  // sizes().pin is in map units per drawn unit; times s it is screen px per drawn unit.
  const k = sizes(s).pin * s * 1.3;
  const half = Math.max(12 * k, 16);
  return { left: half, top: 32 * k + 2, right: half, bottom: 18 };
}

/** The px round a landmark's point that its art covers at scale `s` (drawn about 30 wide and 36 tall, standing on it). */
export function landmarkMarkPx(s: number): { left: number; top: number; right: number; bottom: number } {
  const k = sizes(s).landmark * s;
  return { left: 15 * k, top: 36 * k, right: 15 * k, bottom: 4 * k };
}

export function sizeStep(s: number): number {
  return SIZE_STEP ** Math.round(Math.log(s) / Math.log(SIZE_STEP));
}

/**
 * The label tier for scale `s`, sticking with `prev` until the scale is clearly past a
 * threshold (5% either way), so a camera settling right on a threshold does not flicker
 * names on and off.
 */
export function tierWithHysteresis(s: number, prev: 0 | 1 | 2): 0 | 1 | 2 {
  const next = sizes(s).tier;
  if (next === prev) return prev;
  const band = 0.05;
  if (next > prev) return sizes(s / (1 + band)).tier > prev ? next : prev;
  return sizes(s * (1 + band)).tier < prev ? next : prev;
}
