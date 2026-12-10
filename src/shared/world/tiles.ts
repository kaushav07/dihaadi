/**
 * Outdoor tile ids in the shared tileset (see docs/art-pipeline.md). Ids 0-11 are indoor.
 * Tiles marked "overlay" are transparent around the object and go on the deco layer.
 */
export const T = {
  road: 12,
  roadDashH: 13,
  roadDashV: 14,
  zebra: 15,
  footpath: 16,
  plaza: 17,
  grass: 18,
  grassTufts: 19,
  flowers: 20,
  water: 21,
  /** Overlay. */
  tree: 22,
  /** Overlay. */
  bush: 23,
  /** Overlay. */
  fence: 24,
  wallCream: 25,
  wallPink: 26,
  wallBlue: 27,
  roofRed: 28,
  roofTerrace: 29,
  roofGreen: 30,
  /** Overlay, on a terrace roof. */
  waterTank: 31,
  /** Overlay. */
  houseDoor: 32,
  /** Overlay. */
  window: 33,
  /** Overlay. */
  chaiAwning: 34,
  /** Overlay. */
  kiranaAwning: 35,
  /** Overlay. */
  cafeAwning: 36,
  /** Overlay. */
  signboard: 37,
  glass: 38,
  glassTeal: 39,
  /** Overlay. */
  glassDoor: 40,
  stationWall: 41,
  /** Overlay. */
  metroSign: 42,
  /** Overlay. */
  lamp: 43,
  /** Overlay. */
  bench: 44,
  /** Overlay; the auto faces left, so this tile is on the left. */
  autoFront: 45,
  /** Overlay. */
  autoBack: 46,
  /** Overlay. */
  foodTable: 47,
  towerRoof: 48,
  stationRoof: 49,
  boundaryWall: 50,
  pothole: 51,
} as const;

/** Sheets in npcs.png, left to right. */
export const NPC_SPRITES = {
  aunty: 0,
  uncle: 1,
  officeGuy: 2,
  guard: 3,
  student: 4,
  officeWoman: 5,
} as const;

/** How many sheets npcs.png holds. */
export const NPC_SPRITE_COUNT = 6;
