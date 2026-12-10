/** Beyond this distance (source px) a remote avatar jumps instead of gliding, e.g. after a reconnect. */
export const SNAP_DISTANCE = 64;
/** How quickly a remote avatar closes the gap to its last known position, per second. */
export const FOLLOW_RATE = 12;

export type Point = { x: number; y: number };

/**
 * Moves `current` toward `target` for `dtMs`, easing out so updates that arrive
 * about five times a second still look like smooth walking. Frame-rate independent.
 */
export function approach(current: Point, target: Point, dtMs: number): Point {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const distance = Math.hypot(dx, dy);
  if (distance > SNAP_DISTANCE || distance < 0.1) return { ...target };
  const t = 1 - Math.exp((-FOLLOW_RATE * dtMs) / 1000);
  return { x: current.x + dx * t, y: current.y + dy * t };
}

/**
 * The point a fraction `t` (0-1) of the way along a polyline, by length.
 * Used to place a travelling Player on the map.
 */
export function pointAlong(points: Point[], t: number): Point {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  const lengths = points.slice(1).map((p, i) => {
    const prev = points[i] as Point;
    return Math.hypot(p.x - prev.x, p.y - prev.y);
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  let left = Math.min(1, Math.max(0, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i] as number;
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    if (left <= len && len > 0) return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
    left -= len;
  }
  return { ...(points[points.length - 1] as Point) };
}
