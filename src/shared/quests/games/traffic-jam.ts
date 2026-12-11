import { mulberry32, xmur3 } from "../../world/random";

export type Dir = "up" | "down" | "left" | "right";
export type VehicleKind = "bike" | "auto" | "car";
export type Vehicle = { id: number; kind: VehicleKind; r: number; c: number; len: 1 | 2; dir: Dir };

/** The junction is a square grid this many cells across. */
export const JAM_SIZE = 6;
/** Seconds to clear the junction. */
export const JAM_SECONDS = 45;

const horizontal = (d: Dir) => d === "left" || d === "right";

/** The cells a vehicle sits on. Two-cell vehicles lie along the way they face. */
export function cellsOf(v: Vehicle): [number, number][] {
  if (v.len === 1) return [[v.r, v.c]];
  return horizontal(v.dir)
    ? [
        [v.r, v.c],
        [v.r, v.c + 1],
      ]
    : [
        [v.r, v.c],
        [v.r + 1, v.c],
      ];
}

/** The cells between the vehicle's front and the edge it drives off. */
export function pathOf(v: Vehicle, size = JAM_SIZE): [number, number][] {
  const out: [number, number][] = [];
  const endR = v.r + v.len - 1;
  const endC = v.c + v.len - 1;
  if (v.dir === "right") for (let c = endC + 1; c < size; c++) out.push([v.r, c]);
  if (v.dir === "left") for (let c = v.c - 1; c >= 0; c--) out.push([v.r, c]);
  if (v.dir === "down") for (let r = endR + 1; r < size; r++) out.push([r, v.c]);
  if (v.dir === "up") for (let r = v.r - 1; r >= 0; r--) out.push([r, v.c]);
  return out;
}

function occupancy(vs: Vehicle[], skip?: number): Set<string> {
  const set = new Set<string>();
  for (const v of vs) if (v.id !== skip) for (const [r, c] of cellsOf(v)) set.add(`${r},${c}`);
  return set;
}

/** Whether the vehicle can drive straight off the junction right now. */
export function canExit(vs: Vehicle[], id: number, size = JAM_SIZE): boolean {
  const v = vs.find((x) => x.id === id);
  if (!v) return false;
  const taken = occupancy(vs, id);
  return pathOf(v, size).every(([r, c]) => !taken.has(`${r},${c}`));
}

/** Whether every vehicle can be cleared one at a time. Clearing only frees cells, so greedy is exact. */
export function isSolvable(vs: Vehicle[], size = JAM_SIZE): boolean {
  let left = vs;
  for (;;) {
    const next = left.find((v) => canExit(left, v.id, size));
    if (!next) return left.length === 0;
    left = left.filter((v) => v.id !== next.id);
  }
}

const KINDS: { kind: VehicleKind; len: 1 | 2 }[] = [
  { kind: "bike", len: 1 },
  { kind: "auto", len: 2 },
  { kind: "car", len: 2 },
  { kind: "bike", len: 1 },
];
const DIRS: Dir[] = ["up", "down", "left", "right"];

/** A solvable jam of `count` vehicles, with at least one stuck behind another. The seed fixes the layout. */
export function makeJam(seed: string, count = 11, size = JAM_SIZE): Vehicle[] {
  const rng = mulberry32(xmur3(seed));
  for (let attempt = 0; attempt < 500; attempt++) {
    const vs: Vehicle[] = [];
    for (let tries = 0; vs.length < count && tries < 200; tries++) {
      const { kind, len } = KINDS[Math.floor(rng() * KINDS.length)] as (typeof KINDS)[number];
      const dir = DIRS[Math.floor(rng() * 4)] as Dir;
      const r = Math.floor(rng() * size);
      const c = Math.floor(rng() * size);
      const v: Vehicle = { id: vs.length, kind, r, c, len, dir };
      const cells = cellsOf(v);
      if (cells.some(([cr, cc]) => cr >= size || cc >= size)) continue;
      const taken = occupancy(vs);
      if (cells.some(([cr, cc]) => taken.has(`${cr},${cc}`))) continue;
      vs.push(v);
    }
    if (vs.length < count) continue;
    const free = vs.filter((v) => canExit(vs, v.id, size)).length;
    if (free >= 1 && free < vs.length && isSolvable(vs, size)) return vs;
  }
  throw new Error(`no jam for seed ${seed}`);
}

/** Score 0 to 100: most of it for vehicles cleared, the rest for finishing fast, minus honks at blocked ones. */
export function jamScore(r: { total: number; cleared: number; blockedTaps: number; secondsLeft: number }): number {
  const cleared = (70 * r.cleared) / Math.max(1, r.total);
  const fast = r.cleared === r.total ? (30 * Math.max(0, r.secondsLeft)) / JAM_SECONDS : 0;
  return Math.max(0, Math.min(100, Math.round(cleared + fast - 4 * r.blockedTaps)));
}
