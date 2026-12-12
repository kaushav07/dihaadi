import type { Point } from "./geometry";

/**
 * Label collision avoidance for the map's station and hub names. Labels keep a fixed size on
 * screen (12px) whatever the zoom, so how much room they need in map units shrinks as the
 * Player zooms in: zoomed out only the most important names fit, zoomed in nearly all do.
 * Greedy by priority: each label tries a few spots round its pin and is hidden if none is free.
 */

export type LabelItem = {
  id: string;
  x: number;
  y: number;
  text: string;
  /** Higher goes first: interchanges, hubs, where the Player is. */
  priority: number;
};

export type Placement = { dx: number; dy: number; anchor: "start" | "middle" | "end" };

/** Where a label may sit round its pin, in screen px, best first. */
export const SPOTS: readonly Placement[] = [
  { dx: 9, dy: -5, anchor: "start" },
  { dx: -9, dy: -5, anchor: "end" },
  { dx: 9, dy: 12, anchor: "start" },
  { dx: -9, dy: 12, anchor: "end" },
  { dx: 0, dy: -12, anchor: "middle" },
  { dx: 0, dy: 22, anchor: "middle" },
];

/** Rough width of a 12px heavy label, per character, and its height, in screen px. */
const CHAR_PX = 6.7;
const ASCENT_PX = 10;
const DESCENT_PX = 3;
/** Breathing room kept between labels, in screen px. */
const PAD_PX = 2;
/** Room round a pin no label may cover, in screen px. */
const PIN_PX = 5;

type Box = { x0: number; y0: number; x1: number; y1: number };

/** A label's box in map units at camera scale `s`. */
export function labelBox(item: Pick<LabelItem, "x" | "y" | "text">, spot: Placement, s: number): Box {
  const w = item.text.length * CHAR_PX;
  const left = spot.anchor === "start" ? spot.dx : spot.anchor === "end" ? spot.dx - w : spot.dx - w / 2;
  return {
    x0: item.x + (left - PAD_PX) / s,
    x1: item.x + (left + w + PAD_PX) / s,
    y0: item.y + (spot.dy - ASCENT_PX - PAD_PX) / s,
    y1: item.y + (spot.dy + DESCENT_PX + PAD_PX) / s,
  };
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** A coarse grid of boxes, so each check only looks at nearby labels. */
class Grid {
  private cells = new Map<string, Box[]>();
  constructor(private size: number) {}
  private keys(b: Box): string[] {
    const out: string[] = [];
    for (let x = Math.floor(b.x0 / this.size); x <= Math.floor(b.x1 / this.size); x++)
      for (let y = Math.floor(b.y0 / this.size); y <= Math.floor(b.y1 / this.size); y++) out.push(`${x},${y}`);
    return out;
  }
  hits(b: Box): boolean {
    return this.keys(b).some((k) => this.cells.get(k)?.some((o) => overlaps(o, b)));
  }
  add(b: Box): void {
    for (const k of this.keys(b)) {
      const list = this.cells.get(k);
      if (list) list.push(b);
      else this.cells.set(k, [b]);
    }
  }
}

/** A marker drawn at a fixed size on screen (the Home pin and its name), in px round its point. */
export type KeepOut = { x: number; y: number; left: number; top: number; right: number; bottom: number };

/**
 * Which labels show at camera scale `s`, and where: a placement per shown label id. Pins in
 * `pins` (every station and hub) are kept clear too, so a name never hides a stop, and so are
 * the `keepOut` markers (the Home pin), so no name hides under them.
 */
export function placeLabels(
  items: LabelItem[],
  s: number,
  pins: Point[] = [],
  keepOut: KeepOut[] = [],
): Map<string, Placement> {
  const grid = new Grid(80 / s);
  for (const p of pins) {
    const r = PIN_PX / s;
    grid.add({ x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r });
  }
  for (const k of keepOut)
    grid.add({ x0: k.x - k.left / s, y0: k.y - k.top / s, x1: k.x + k.right / s, y1: k.y + k.bottom / s });
  const order = [...items].sort((a, b) => b.priority - a.priority || a.text.length - b.text.length);
  const out = new Map<string, Placement>();
  for (const item of order) {
    for (const spot of SPOTS) {
      const box = labelBox(item, spot, s);
      if (grid.hits(box)) continue;
      grid.add(box);
      out.set(item.id, spot);
      break;
    }
  }
  return out;
}

/** Zoom steps the labels are worked out for (about 12% apart), so panning never re-lays them. */
export function labelBucket(s: number): number {
  return Math.round(Math.log(s) / Math.log(1.12));
}

export function bucketScale(bucket: number): number {
  return 1.12 ** bucket;
}
