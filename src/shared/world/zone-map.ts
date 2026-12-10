import { type Builder, doorFront, type GridTile, type WalkMap } from "./neighbourhood";
import { T } from "./tiles";

/** A name painted over the map: a market's banner, a shop's board, a monument's plaque. */
export type ZoneLabel = { x: number; y: number; w: number; text: string };

/** A Zone's walkable map: a market or a landmark, with the names to paint on it. */
export type ZoneMap = WalkMap & { name: string; labels: ZoneLabel[] };

/** Every Zone is this wide, like a street. */
export const ZONE_WIDTH = 40;

/**
 * The way back out: a gate in the middle of the top wall, the Player arriving just inside it.
 * Keeps the two tiles below it clear. Returns the spawn.
 */
export function exitGate(b: Builder, label: string): GridTile {
  const x = Math.floor(b.width / 2);
  b.overlay(x, 0, T.zoneGate, true);
  b.doors.push({ tile: { x, y: 0 }, target: "exit", label });
  b.reserve(x, 1);
  b.reserve(x, 2);
  return doorFront({ tile: { x, y: 0 } });
}

/** People standing on a door's front tile are moved off it. */
export function clearDoorways(b: Builder): void {
  const fronts = new Set(b.doors.map((d) => b.i(doorFront(d).x, doorFront(d).y)));
  for (let k = b.npcs.length - 1; k >= 0; k--) {
    const n = b.npcs[k] as (typeof b.npcs)[number];
    if (fronts.has(b.i(n.tile.x, n.tile.y))) b.npcs.splice(k, 1);
  }
}

export function finish(b: Builder, name: string, labels: ZoneLabel[], spawn: GridTile): ZoneMap {
  clearDoorways(b);
  return {
    name,
    labels,
    width: b.width,
    height: b.height,
    ground: b.ground,
    build: b.build,
    deco: b.deco,
    collide: b.collide,
    buildings: b.buildings,
    doors: b.doors,
    npcs: b.npcs.filter((n) => n.tile.x !== spawn.x || n.tile.y !== spawn.y),
    signs: b.signs,
    spawn,
  };
}
