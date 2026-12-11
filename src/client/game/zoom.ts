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
 * Zoom that covers the whole play area with the room: no margins, ever. A room smaller than the
 * screen's shape is cropped on one side (the camera follows the Player); never further out than the street.
 */
export function coverZoom(viewW: number, freeH: number, roomW: number, roomH: number): number {
  const cover = Math.max(viewW / (roomW * TILE_SIZE), freeH / (roomH * TILE_SIZE));
  return Math.max(streetZoom(viewW, freeH), cover);
}

/**
 * How to fill the screen with a room: the zoom that shows all of it (never less than the street's),
 * and how many columns and rows of extra floor make it the screen's shape, so it covers the
 * play area edge to edge without cropping. A room already bigger than the screen gets none
 * and scrolls. Padding stops at half the room again (a room of mostly empty floor looks wrong);
 * past that the room covers the screen cropped and the camera follows the Player.
 */
/** At most this much of a room's size is added as extra floor. */
const MAX_PAD = 0.5;

export function roomFit(
  viewW: number,
  freeH: number,
  roomW: number,
  roomH: number,
): { zoom: number; padW: number; padH: number } {
  const zoom = Math.max(streetZoom(viewW, freeH), Math.min(viewW / (roomW * TILE_SIZE), freeH / (roomH * TILE_SIZE)));
  const padW = Math.min(Math.ceil(roomW * MAX_PAD), Math.max(0, Math.ceil(viewW / (zoom * TILE_SIZE) - roomW - 1e-9)));
  const padH = Math.min(Math.ceil(roomH * MAX_PAD), Math.max(0, Math.ceil(freeH / (zoom * TILE_SIZE) - roomH - 1e-9)));
  return { zoom: coverZoom(viewW, freeH, roomW + padW, roomH + padH), padW, padH };
}
