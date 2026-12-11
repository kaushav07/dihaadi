/**
 * Shapes for the diorama map: island outlines grown around a city's places, smooth SVG paths,
 * and a seeded random source so trees and clouds land in the same spots every visit. Pure.
 */

export type Point = { x: number; y: number };

/** A small deterministic random source (Park-Miller), returning 0-1. */
export function seeded(seed: number): () => number {
  let s = Math.max(1, Math.floor(seed) % 2147483647);
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function centroid(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

/**
 * The outline of an island holding every point: the star-shaped envelope, seen from the
 * points' centre, of a disc of radius `margin` round each point. Returns at least `minSteps`
 * vertices, one per ray, so the shape follows the city's metro arms instead of a plain circle.
 * `smoothing` averages each ray with its neighbours so the coast is not jagged.
 */
export function islandOutline(
  points: Point[],
  margin: number,
  minSteps = 72,
  smoothing = 2,
  keepAway?: { points: Point[]; gap: number },
): Point[] {
  const c = centroid(points);
  const discs = [{ x: c.x, y: c.y }, ...points];
  // Enough rays that even the farthest disc is crossed by a few of them.
  const far = Math.max(0, ...points.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
  const steps = Math.max(minSteps, Math.ceil((Math.PI * 2 * far) / (margin * 0.5)));
  const radii: number[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    let best = margin;
    for (const p of discs) {
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      // Where the ray from the centre leaves this disc, if it meets it at all.
      const along = dx * ux + dy * uy;
      const across = dx * uy - dy * ux;
      if (Math.abs(across) >= margin) continue;
      const out = along + Math.sqrt(margin * margin - across * across);
      if (out > best) best = out;
    }
    radii.push(best);
  }
  // Smoothing only ever grows a ray, so every point stays inside.
  let r = radii;
  for (let pass = 0; pass < smoothing; pass++) {
    r = r.map((v, i) => {
      const prev = r[(i - 1 + steps) % steps] as number;
      const next = r[(i + 1) % steps] as number;
      return Math.max(v, (prev + v * 2 + next) / 4);
    });
  }
  if (keepAway && keepAway.points.length > 0) r = clipRays(r, c, points, keepAway.points, keepAway.gap);
  return r.map((len, i) => {
    const a = (i / steps) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * len, y: c.y + Math.sin(a) * len };
  });
}

/**
 * Pulls each ray in until its end is at least `gap` nearer the island's own places than any
 * foreign one, so neighbouring islands (Delhi, Noida, Ghaziabad) meet at a strait of sea
 * instead of overlapping: the coast follows the bisector between the two cities' stations.
 * Then smooths by shrinking only, so the trim stays a trim.
 */
/** Map units of land always kept round a city's own station, even on a crowded border. */
const HUG = 5;

function clipRays(radii: number[], c: Point, own: Point[], foreign: Point[], gap: number): number[] {
  const steps = radii.length;
  const far = Math.max(...radii) + gap;
  const near = foreign.filter((f) => Math.hypot(f.x - c.x, f.y - c.y) < far * 2);
  if (near.length === 0) return radii;
  const nearest = (p: Point, list: Point[]) => Math.min(...list.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  const ok = (len: number, ux: number, uy: number) => {
    const p = { x: c.x + ux * len, y: c.y + uy * len };
    return nearest(p, near) - nearest(p, own) >= gap;
  };
  // However tight the border, a ray always reaches HUG past any own station it passes near.
  const floor = radii.map((len, i) => {
    const a = (i / steps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    let f = 0;
    for (const p of own) {
      const along = (p.x - c.x) * ux + (p.y - c.y) * uy;
      const across = (p.x - c.x) * uy - (p.y - c.y) * ux;
      if (Math.abs(across) < HUG) f = Math.max(f, along + Math.sqrt(HUG * HUG - across * across));
    }
    return Math.min(len, f);
  });
  let r = radii.map((len, i) => {
    const a = (i / steps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    if (ok(len, ux, uy)) return len;
    // Largest length that keeps the gap, by bisection (the gap shrinks outward along a ray).
    let lo = 0;
    let hi = len;
    if (!ok(lo, ux, uy)) return len * 0.3;
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2;
      if (ok(mid, ux, uy)) lo = mid;
      else hi = mid;
    }
    return lo;
  });
  for (let pass = 0; pass < 2; pass++) {
    r = r.map((v, i) => {
      const prev = r[(i - 1 + steps) % steps] as number;
      const next = r[(i + 1) % steps] as number;
      return Math.min(v, (prev + v * 2 + next) / 4 + 2);
    });
  }
  return r.map((v, i) => Math.max(v, floor[i] as number));
}

/** Ray casting: is the point inside the polygon? */
export function insidePolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Point;
    const b = poly[j] as Point;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function bounds(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

const f = (n: number) => n.toFixed(1);

/** A closed blob through the midpoints of a polygon's edges, bending at each vertex. */
export function closedCurve(poly: Point[]): string {
  const n = poly.length;
  if (n < 3) return "";
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(poly[n - 1] as Point, poly[0] as Point);
  let d = `M${f(start.x)} ${f(start.y)}`;
  for (let i = 0; i < n; i++) {
    const p = poly[i] as Point;
    const m = mid(p, poly[(i + 1) % n] as Point);
    d += ` Q${f(p.x)} ${f(p.y)} ${f(m.x)} ${f(m.y)}`;
  }
  return `${d}Z`;
}

/** An open Catmull-Rom curve through every point, as cubic Béziers. */
export function openCurve(points: Point[]): string {
  if (points.length === 0) return "";
  const first = points[0] as Point;
  let d = `M${f(first.x)} ${f(first.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)] as Point;
    const p1 = points[i] as Point;
    const p2 = points[i + 1] as Point;
    const p3 = points[Math.min(points.length - 1, i + 2)] as Point;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

/** A straight polyline path. */
export function polyline(points: Point[]): string {
  return points.map((p, i) => `${i ? "L" : "M"}${f(p.x)} ${f(p.y)}`).join(" ");
}
