import { EMPTY, type GridTile, type WalkMap } from "./neighbourhood";
import { T } from "./tiles";

/** Extra tiles of floor to add to a room: columns on the left and right, rows above the bottom wall. */
export type RoomPad = { left: number; right: number; bottom: number };

/** Splits `w` extra columns and `h` extra rows over the room's sides: columns either side, rows at the bottom. */
export function padFor(w: number, h: number): RoomPad {
  return { left: Math.floor(w / 2), right: Math.ceil(w / 2), bottom: h };
}

/**
 * Widens and lengthens a room so it is the shape of the screen: more of the same floor, the
 * walls carried along, a few plants against the new side walls. Everything in the room keeps
 * its place relative to the room; `shift` moves any other coordinate (labels, plaques) the same way.
 */
export function padRoom<M extends WalkMap>(map: M, pad: RoomPad): { map: M; shift: (t: GridTile) => GridTile } {
  const { width: W, height: H } = map;
  const { left, right, bottom } = pad;
  const shift = (t: GridTile): GridTile => ({
    x: t.x + (t.x >= 1 ? left : 0) + (t.x >= W - 1 ? right : 0),
    y: t.y + (t.y >= H - 1 ? bottom : 0),
  });
  if (left + right + bottom === 0) return { map, shift };
  const NW = W + left + right;
  const NH = H + bottom;
  const at = (x: number, y: number) => y * W + x;
  // Which source column / row each new column / row copies, and whether it is new.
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
  const ground: number[] = [];
  const build: number[] = [];
  const deco: number[] = [];
  const collide: boolean[] = [];
  for (const row of rows)
    for (const col of cols) {
      const fresh = col.fresh || row.fresh;
      const k = at(col.src, row.src);
      ground.push(map.ground[fresh ? at(col.floor, row.floor) : k] ?? T.grass);
      if (!fresh) {
        build.push(map.build[k] ?? EMPTY);
        deco.push(map.deco[k] ?? EMPTY);
        collide.push(map.collide[k] ?? true);
        continue;
      }
      // A wall carries on into new floor only where it already ran that way (the top wall
      // along new columns, a side wall down new rows); furniture is never copied.
      const b = map.build[k] ?? EMPTY;
      const along = row.fresh
        ? (map.build[at(col.src, Math.max(0, row.src - 1))] ?? EMPTY) !== EMPTY
        : (map.build[at(col.edge, row.src)] ?? EMPTY) !== EMPTY;
      const wall = b !== EMPTY && along ? b : EMPTY;
      build.push(wall);
      deco.push(EMPTY);
      collide.push(wall !== EMPTY);
    }
  // Potted plants against the walls of the new floor: every third row of new columns, every
  // other new row; never in a doorway.
  const fronts = new Set(
    map.doors.map((d) => {
      const t = shift(d.tile);
      return (t.y + (d.facing === "up" ? -1 : 1)) * NW + t.x;
    }),
  );
  const pot = (x: number, y: number, inner: number) => {
    const k = y * NW + x;
    if (collide[k] || collide[y * NW + inner] || deco[k] !== EMPTY || fronts.has(k)) return;
    deco[k] = T.plantPot;
    collide[k] = true;
  };
  if (left > 0) for (let y = 2; y < NH - 3; y += 3) pot(1, y, 2);
  if (right > 0) for (let y = 2; y < NH - 3; y += 3) pot(NW - 2, y, NW - 3);
  for (let y = H - 1; y < H - 1 + bottom; y += 2) {
    pot(1, y, 2);
    pot(NW - 2, y, NW - 3);
  }
  const move = <O extends { tile: GridTile }>(o: O): O => ({ ...o, tile: shift(o.tile) });
  return {
    map: {
      ...map,
      width: NW,
      height: NH,
      ground,
      build,
      deco,
      collide,
      buildings: map.buildings.map((b) => ({ ...b, ...shift(b) })),
      doors: map.doors.map(move),
      npcs: map.npcs.map(move),
      signs: map.signs.map(move),
      spawn: shift(map.spawn),
    },
    shift,
  };
}
