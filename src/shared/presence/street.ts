import { type Facing, MAX_PATH_POINTS, type Point } from "./protocol";
import { roomLocationId } from "./rooms";

/**
 * Other Players in the streets. A street (and each market or landmark Zone off it) is a presence
 * location like a room, but to keep Durable Object requests low on the free tier a street client
 * sends a batched path of the turns it walked at most every {@link STREET_SEND_INTERVAL_MS}, and
 * only while moving; the others replay it at walking pace.
 */
export const STREET_SEND_INTERVAL_MS = 1500;

/** The presence location of a street place, or of a Zone off it. Never the same as an office's. */
export function streetLocationId(place: { kind: string; id: string }, zone: string | null): string {
  return roomLocationId("street", place.kind, place.id, ...(zone ? [zone] : []));
}

export type PathBatch = { points: Point[]; facing: Facing };

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Whether `b` lies on the straight run from `a` on through to `c` (so `b` is no turn). */
function straight(a: Point, b: Point, c: Point): boolean {
  const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
  return cross === 0 && dot >= 0;
}

/**
 * Collects the local Player's positions every frame and says when to send a path: the first
 * position at once (so others see where they are), then at most one batch per interval holding
 * the turns walked since the last one and where they are now. Nothing while standing still.
 */
export class PathBatcher {
  private pending: Point[] = [];
  /** The last point sent, which the next batch walks on from. */
  private anchor: Point | null = null;
  private facing: Facing = "down";
  private sentFacing: Facing | null = null;
  private sentAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly intervalMs = STREET_SEND_INTERVAL_MS) {}

  /** Forget what was sent (after a reconnect the server has us at its spawn point). */
  reset(): void {
    this.pending = [];
    this.anchor = null;
    this.sentFacing = null;
    this.sentAt = Number.NEGATIVE_INFINITY;
  }

  /** Call every frame with the Player's position. Returns a batch to send now, or null. */
  record(at: Point, facing: Facing, now: number): PathBatch | null {
    const p = { x: Math.round(at.x), y: Math.round(at.y) };
    this.facing = facing;
    const last = this.pending[this.pending.length - 1] ?? this.anchor;
    if (!last || !same(last, p)) {
      const before = this.pending.length >= 2 ? this.pending[this.pending.length - 2] : this.anchor;
      // Still going the same way: the newest point moves on rather than adding one.
      if (this.pending.length > 0 && before && last && straight(before, last, p))
        this.pending[this.pending.length - 1] = p;
      else this.pending.push(p);
    }
    if (now - this.sentAt < this.intervalMs) return null;
    const turned = this.sentFacing !== this.facing;
    if (this.pending.length === 0 && !turned) return null;
    const points = this.pending.length > 0 ? this.pending.slice(-MAX_PATH_POINTS) : [this.anchor ?? p];
    this.anchor = points[points.length - 1] as Point;
    this.pending = [];
    this.sentFacing = this.facing;
    this.sentAt = now;
    return { points, facing: this.facing };
  }
}
