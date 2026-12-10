import { TILE_SIZE } from "./constants";

/** Tiles a street shows at least: roughly a GBA screen. */
const STREET_VIEW = { w: 15, h: 11 };

/**
 * Whole-number zoom for a street: about a GBA screen or more, between 2 and 4.
 * `viewW` is the canvas width and `freeH` the height between the top bar and the tab bar.
 */
export function streetZoom(viewW: number, freeH: number): number {
  const fit = Math.floor(Math.min(viewW / (TILE_SIZE * STREET_VIEW.w), freeH / (TILE_SIZE * STREET_VIEW.h)));
  return Math.min(4, Math.max(2, fit));
}

/**
 * Zoom that fits a whole room (`roomW` x `roomH` tiles, plus half a tile of breathing room
 * round it) into the play area. Whole numbers keep pixels crisp, so the largest whole zoom
 * is used unless it would waste more than a fifth of the space. A room too big to fit at
 * the street's zoom is walked at the street's zoom instead, with the camera following.
 */
export function roomZoom(viewW: number, freeH: number, roomW: number, roomH: number): number {
  const street = streetZoom(viewW, freeH);
  const fit = Math.min(viewW / ((roomW + 1) * TILE_SIZE), freeH / ((roomH + 1) * TILE_SIZE));
  if (fit <= street) return street;
  const whole = Math.floor(fit);
  return whole / fit >= 0.8 ? whole : fit;
}
