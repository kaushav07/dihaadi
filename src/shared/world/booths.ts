import type { Builder, GridTile } from "./neighbourhood";
import type { Rng } from "./random";
import { NPC_SPRITES, T } from "./tiles";

/**
 * Street booths every neighbourhood has: a Mother Dairy milk booth (green and white, milk,
 * dahi, paneer, kulfi, ice cream) and a medical store. Each is two tiles wide with its keeper
 * standing behind the counter; the Player buys by facing the counter from below.
 */
export type BoothKind = "mother-dairy" | "chemist";

const BOOTHS: Record<BoothKind, { left: number; right: number; lineSetId: string; sprite: number; sign: string }> = {
  "mother-dairy": {
    left: T.milkBooth,
    right: T.milkBoothCounter,
    lineSetId: "venue.mother-dairy",
    sprite: NPC_SPRITES.uncle,
    sign: "Mother Dairy. Doodh, dahi, paneer, kulfi. Chocobar ₹9 (yes, still).",
  },
  chemist: {
    left: T.chemistBooth,
    right: T.chemistBoothCounter,
    lineSetId: "venue.chemist",
    sprite: NPC_SPRITES.officeGuy,
    sign: "Medical Store. Dolo hai. ORS hai. Doctor ki parchi? Optional (it is not).",
  },
};

export const ROAD = new Set<number>([T.road, T.roadDashH, T.roadDashV, T.zebra]);

export function lostFrom(before: ReadonlySet<number>, after: ReadonlySet<number>): number {
  let lost = 0;
  for (const k of before) if (!after.has(k)) lost++;
  return lost;
}

/** Tiles reachable on foot from `from`, treating `blocked` as walls too. */
export function reach(b: Builder, from: GridTile, blocked: ReadonlySet<number>): Set<number> {
  const seen = new Set<number>();
  const start = b.i(from.x, from.y);
  if (b.collide[start] || blocked.has(start)) return seen;
  const queue = [start];
  seen.add(start);
  while (queue.length > 0) {
    const k = queue.pop() as number;
    const x = k % b.width;
    const y = Math.floor(k / b.width);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
      const n = b.i(nx, ny);
      if (seen.has(n) || b.collide[n] || blocked.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

/**
 * Puts one booth of each kind on open ground near the spawn, where it closes off nothing: every
 * tile that was reachable (bar the booth's own and its keeper's) stays reachable, and the counter
 * can be walked up to. Rows from `minY` to `maxY` first, then anywhere below. Returns the kinds placed.
 */
export function addBooths(b: Builder, spawn: GridTile, rng: Rng, rows: { minY: number; maxY: number }): BoothKind[] {
  const placed: BoothKind[] = [];
  for (const kind of ["mother-dairy", "chemist"] as const) {
    const booth = BOOTHS[kind];
    const before = reach(b, spawn, new Set());
    // The main street first; a crowded one sends the booth down to the market.
    const spots = (minY: number, maxY: number) => {
      const out: GridTile[] = [];
      for (let y = Math.max(2, minY); y <= Math.min(b.height - 3, maxY); y++)
        for (let x = 1; x < b.width - 2; x++) out.push({ x, y });
      return rng.shuffle(out);
    };
    const candidates = [...spots(rows.minY, rows.maxY), ...spots(rows.maxY + 1, b.height)];
    for (const { x, y } of candidates) {
      // Keeper's row, booth row and the row the Player stands on, two tiles wide.
      const tiles = [
        [x, y - 1],
        [x + 1, y - 1],
        [x, y],
        [x + 1, y],
        [x, y + 1],
        [x + 1, y + 1],
      ];
      if (!tiles.every(([tx, ty]) => b.isFree(tx as number, ty as number))) continue;
      // Not on the road: booths stand on the footpath or the plaza.
      if (tiles.slice(0, 4).some(([tx, ty]) => ROAD.has(b.ground[b.i(tx as number, ty as number)] as number))) continue;
      if (Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 3) continue;
      const front = b.i(x, y + 1);
      if (!before.has(front)) continue;
      // The booth may close off only itself; its keeper stays on open ground (walkers can slip
      // round them), and with the keeper standing there at most one tile beside them is boxed in.
      const booth2 = new Set([b.i(x, y), b.i(x + 1, y)]);
      const open = reach(b, spawn, booth2);
      if (!open.has(b.i(x, y - 1)) || lostFrom(before, open) > booth2.size) continue;
      const withKeeper = reach(b, spawn, new Set([...booth2, b.i(x, y - 1)]));
      if (lostFrom(before, withKeeper) > booth2.size + 2) continue;
      b.overlay(x, y, booth.left, true);
      b.overlay(x + 1, y, booth.right, true);
      b.sign(x, y, booth.sign);
      b.sign(x + 1, y, booth.sign);
      b.npc(x, y - 1, booth.sprite, booth.lineSetId, false, "down");
      b.reserve(x + 1, y - 1);
      b.reserve(x, y + 1);
      b.reserve(x + 1, y + 1);
      placed.push(kind);
      break;
    }
  }
  return placed;
}
