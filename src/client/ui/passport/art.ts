import { realToGame } from "../../../shared/clock";

/** Tiles are 16px squares, 4 to a row of tileset.png (scripts/generate-placeholder-art.mjs). */
export const TILE_PX = 16;
export const TILE_COLUMNS = 4;
export const TILESET_URL = "/assets/placeholder/tileset.png";

/** Where a tile sits in the tileset, in source pixels. */
export function tileOrigin(tile: number): { x: number; y: number } {
  return { x: (tile % TILE_COLUMNS) * TILE_PX, y: Math.floor(tile / TILE_COLUMNS) * TILE_PX };
}

/**
 * CSS for one tile of tileset.png at `scale`, as a sprite. Only the width of the sheet is fixed
 * (its height grows as tiles are added), so the background is sized by width alone.
 */
export function tileStyle(
  tile: number,
  scale = 3,
): { width: string; height: string; backgroundSize: string; backgroundPosition: string } {
  const size = TILE_PX * scale;
  const { x, y } = tileOrigin(tile);
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundSize: `${TILE_COLUMNS * size}px auto`,
    backgroundPosition: `-${x * scale}px -${y * scale}px`,
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The game date a stamp was earned, as a passport stamp prints it ("8 Apr 2027"). */
export function stampDate(realMs: number): string {
  const t = realToGame(realMs);
  return `${t.day} ${MONTHS[t.month - 1]} ${t.year}`;
}

/** A slight, stable tilt per stamp, like a real rubber stamp pressed by hand. */
export function stampTilt(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 13) - 6;
}
