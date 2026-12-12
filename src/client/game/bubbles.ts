import { TILE_SIZE } from "./constants";

/** A shout still up: where it is (a tile centre) and until when. */
export type Showing = { x: number; y: number; until: number };

/**
 * True if a bubble over `at` would not cover one still showing. Bubbles wrap at 90px and stay
 * up longer than the gap between shouts, so neighbouring hawkers used to talk over each other.
 */
export function clearOfBubbles(at: { x: number; y: number }, showing: Showing[], now: number): boolean {
  return !showing.some((b) => b.until > now && Math.abs(b.x - at.x) < 96 && Math.abs(b.y - at.y) < 2 * TILE_SIZE);
}
