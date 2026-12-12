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

/** A box in world pixels, from its top-left corner. */
export type Box = { x: number; y: number; w: number; h: number };

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * How far (world pixels, up is negative) to move a speech bubble so it covers no shop sign: the
 * smallest move that clears them all, up over a sign or down under it, within `limit` and the
 * view's top `minY`. Zero when it covers none, or when nothing near enough is clear.
 */
export function clearOfSigns(bubble: Box, signs: readonly Box[], minY = Number.NEGATIVE_INFINITY, limit = 40): number {
  const hit = signs.filter((s) => overlaps(bubble, s));
  if (hit.length === 0) return 0;
  const moves = hit
    .flatMap((s) => [s.y - (bubble.y + bubble.h) - 1, s.y + s.h + 1 - bubble.y])
    .filter((dy) => Math.abs(dy) <= limit && bubble.y + dy >= minY)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  return moves.find((dy) => !signs.some((s) => overlaps({ ...bubble, y: bubble.y + dy }, s))) ?? 0;
}
