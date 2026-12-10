/**
 * Asset keys and paths. To swap in the official art, replace the files under
 * public/assets/placeholder/ (or change the paths in BootScene); see docs/art-pipeline.md.
 */
export const ASSETS = {
  /** Image key; must match the tileset name inside the Tiled map. */
  tileset: "tileset",
  avatar: "avatar",
  /** Street people: six avatar-style sheets side by side. */
  npcs: "npcs",
  /** Brand, Company and Outlet-kind emblems, 16x16 frames (see src/shared/world/emblems.ts). */
  emblems: "emblems",
  homeMap: "home-room",
  /** Shared template for every office hub interior (v0.1). */
  officeMap: "office-hub",
  /** Shared template for every metro station interior (v0.1). */
  stationMap: "metro-station",
} as const;

/** Layer names in the Tiled map. */
export const LAYERS = {
  floor: "floor",
  walls: "walls",
  furniture: "furniture",
  objects: "objects",
} as const;
