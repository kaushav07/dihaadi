import type { Tile } from "./grid";

const STEPS: Tile[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export type PathGrid = {
  width: number;
  height: number;
  isBlocked: (x: number, y: number) => boolean;
};

function inBounds(g: PathGrid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < g.width && y < g.height;
}

/**
 * Shortest 4-direction path from `from` to `to`, excluding `from`.
 * If `to` is blocked (a desk, say), the path ends on the nearest reachable
 * tile next to it. Returns null when nothing reachable qualifies, [] when already there.
 */
export function findPath(grid: PathGrid, from: Tile, to: Tile): Tile[] | null {
  if (!inBounds(grid, to.x, to.y)) return null;
  const isGoal = (x: number, y: number): boolean => {
    if (!grid.isBlocked(to.x, to.y)) return x === to.x && y === to.y;
    return Math.abs(x - to.x) + Math.abs(y - to.y) === 1;
  };
  const key = (x: number, y: number) => y * grid.width + x;
  const prev = new Map<number, Tile | null>([[key(from.x, from.y), null]]);
  const queue: Tile[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as Tile;
    if (isGoal(cur.x, cur.y)) {
      const path: Tile[] = [];
      for (let t: Tile | null = cur; t && prev.get(key(t.x, t.y)); t = prev.get(key(t.x, t.y)) ?? null) path.push(t);
      return path.reverse();
    }
    for (const s of STEPS) {
      const nx = cur.x + s.x;
      const ny = cur.y + s.y;
      if (!inBounds(grid, nx, ny) || grid.isBlocked(nx, ny) || prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}
