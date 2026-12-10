/**
 * Asset keys and paths. To swap in the official art, replace the files under
 * public/assets/placeholder/ (or change the paths in BootScene); see docs/art-pipeline.md.
 */
export const ASSETS = {
  /** Image key; must match the tileset name inside the Tiled map. */
  tileset: "tileset",
  avatar: "avatar",
  homeMap: "home-room",
} as const;

/** Layer names in the Tiled map. */
export const LAYERS = {
  floor: "floor",
  walls: "walls",
  furniture: "furniture",
  objects: "objects",
} as const;
