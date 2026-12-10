import { TILE_SIZE } from "./constants";

export type Tile = { x: number; y: number };

/** Tile containing a world-space pixel position. */
export function pixelToTile(px: number, py: number, tileSize = TILE_SIZE): Tile {
  return { x: Math.floor(px / tileSize), y: Math.floor(py / tileSize) };
}

/** World-space pixel position of a tile's centre. */
export function tileCenter(tile: Tile, tileSize = TILE_SIZE): { x: number; y: number } {
  return { x: tile.x * tileSize + tileSize / 2, y: tile.y * tileSize + tileSize / 2 };
}

/** True when two tiles touch, including diagonally. */
export function isAdjacent(a: Tile, b: Tile): boolean {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1;
}

/**
 * Largest whole-number zoom at which the whole map fits the viewport (minimum 1),
 * so pixel art is never scaled by a fraction.
 */
export function integerZoom(viewW: number, viewH: number, mapW: number, mapH: number): number {
  return Math.max(1, Math.floor(Math.min(viewW / mapW, viewH / mapH)));
}
