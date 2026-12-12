import { STEP_MS, TILE_SIZE } from "./constants";

/** Beyond this distance (source px) a remote avatar jumps instead of gliding, e.g. after a reconnect. */
export const SNAP_DISTANCE = 64;
/** How quickly a remote avatar closes the gap to its last known position, per second. */
export const FOLLOW_RATE = 12;

export type Point = { x: number; y: number };

/** Street walkers' pace when replaying a path: one tile a step, as the local Player walks. */
export const PATH_WALK_SPEED = TILE_SIZE / STEP_MS;
/** More path than this left to walk (a long lag, a door, a reconnect) and the walker jumps to its end. */
export const PATH_SNAP_DISTANCE = TILE_SIZE * 24;
/** A walker behind by more than this much walking hurries so the lag never grows past one batch. */
export const PATH_CATCH_UP_MS = 1500;

/** How far it is from `at` through every point of `queue`. */
export function pathLength(at: Point, queue: readonly Point[]): number {
  let total = 0;
  let from = at;
  for (const p of queue) {
    total += Math.hypot(p.x - from.x, p.y - from.y);
    from = p;
  }
  return total;
}

/**
 * Walks a remote Player along the points of their path for `dtMs`, at walking pace or faster when
 * far behind. Returns where they are, the points still ahead and the way they moved (for facing),
 * or `moved` null when they did not move. Frame-rate independent.
 */
export function walkAlong(
  at: Point,
  queue: readonly Point[],
  dtMs: number,
  speed = PATH_WALK_SPEED,
): { at: Point; queue: Point[]; moved: Point | null } {
  const left = pathLength(at, queue);
  const end = queue[queue.length - 1];
  if (!end) return { at: { ...at }, queue: [], moved: null };
  if (left > PATH_SNAP_DISTANCE) return { at: { ...end }, queue: [], moved: null };
  let budget = Math.max(speed, left / PATH_CATCH_UP_MS) * dtMs;
  let pos = { ...at };
  let moved: Point | null = null;
  const rest = [...queue];
  while (rest.length > 0 && budget > 0) {
    const next = rest[0] as Point;
    const dx = next.x - pos.x;
    const dy = next.y - pos.y;
    const d = Math.hypot(dx, dy);
    if (d > 0) moved = { x: dx, y: dy };
    if (d <= budget) {
      pos = { ...next };
      budget -= d;
      rest.shift();
    } else {
      pos = { x: pos.x + (dx / d) * budget, y: pos.y + (dy / d) * budget };
      budget = 0;
    }
  }
  return { at: pos, queue: rest, moved };
}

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
