import type { RoomPad } from "../../shared/world/room-fit";

/** The parts of a Tiled JSON map that padding touches. */
export type TiledMap = {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  layers: TiledLayer[];
  [key: string]: unknown;
};
export type TiledLayer =
  | { type: "tilelayer"; name: string; width: number; height: number; data: number[]; [key: string]: unknown }
  | {
      type: "objectgroup";
      name: string;
      objects: { x: number; y: number; [key: string]: unknown }[];
      [key: string]: unknown;
    };

/**
 * A Tiled room (Home, the office hub, the metro concourse) with extra floor so it is the
 * screen's shape: columns either side, rows above the bottom wall. The floor layer repeats its
 * edge, `walls` carries a wall on where it already ran that way, and furniture is not copied.
 * Objects (the spawn, the door, the laptop) move with the room. Pure, returns a new map.
 */
export function padTiledMap(map: TiledMap, pad: RoomPad, wallLayer = "walls", floorLayer = "floor"): TiledMap {
  const { width: W, height: H, tilewidth: tw, tileheight: th } = map;
  const { left, right, bottom } = pad;
  if (left + right + bottom === 0) return map;
  const NW = W + left + right;
  const NH = H + bottom;
  // Each new column or row copies the one inside it (`src`), checking `edge` for walls that run
  // on; floors copy `floor`, picked so a checkerboard keeps alternating.
  const cols: { src: number; fresh: boolean; edge: number; floor: number }[] = [];
  for (let x = 0; x < W; x++) {
    if (x === 1)
      for (let n = 0; n < left; n++) cols.push({ src: 1, fresh: true, edge: 2, floor: (left - n) % 2 ? 2 : 1 });
    if (x === W - 1)
      for (let n = 0; n < right; n++)
        cols.push({ src: W - 2, fresh: true, edge: W - 3, floor: (n + 1) % 2 ? W - 3 : W - 2 });
    cols.push({ src: x, fresh: false, edge: x, floor: x });
  }
  const rows: { src: number; fresh: boolean; floor: number }[] = [];
  for (let y = 0; y < H; y++) {
    if (y === H - 1)
      for (let n = 0; n < bottom; n++) rows.push({ src: H - 2, fresh: true, floor: (n + 1) % 2 ? H - 3 : H - 2 });
    rows.push({ src: y, fresh: false, floor: y });
  }
  const shiftX = (px: number) => px + (px >= tw ? left * tw : 0) + (px >= (W - 1) * tw ? right * tw : 0);
  const shiftY = (py: number) => py + (py >= (H - 1) * th ? bottom * th : 0);
  const layers = map.layers.map((layer): TiledLayer => {
    if (layer.type === "objectgroup")
      return { ...layer, objects: layer.objects.map((o) => ({ ...o, x: shiftX(o.x), y: shiftY(o.y) })) };
    const at = (x: number, y: number) => layer.data[y * W + x] ?? 0;
    const data: number[] = [];
    for (const row of rows)
      for (const col of cols) {
        const v = at(col.src, row.src);
        if (!col.fresh && !row.fresh) data.push(v);
        else if (layer.name === floorLayer) data.push(at(col.floor, row.floor));
        else {
          // Walls, and runs of the same furniture (a track, a counter), carry on; nothing else is copied.
          const along = row.fresh ? at(col.src, Math.max(0, row.src - 1)) : at(col.edge, row.src);
          data.push(v !== 0 && along === v && (layer.name === wallLayer || !row.fresh) ? v : 0);
        }
      }
    return { ...layer, width: NW, height: NH, data };
  });
  return { ...map, width: NW, height: NH, layers };
}
