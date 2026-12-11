import type { QuestGiver } from "../quests/engine";
import { keepOutTiles } from "./crowd";
import { type GridTile, reachableFrom, type StreetNpc, type WalkMap } from "./neighbourhood";

/**
 * Side quest givers stand a few steps from where the Player arrives, on open reachable tiles
 * that are nobody's and not a doorway, so the "!" over them is the first thing seen. They stay
 * put (and still step aside when pushed past). Same map and givers, same spots.
 */
export function placeGivers<M extends WalkMap>(map: M, givers: QuestGiver[], near: GridTile = map.spawn): M {
  if (givers.length === 0) return map;
  const W = map.width;
  const k = (t: GridTile) => t.y * W + t.x;
  const reach = reachableFrom(map, map.spawn);
  const keepOut = keepOutTiles(map);
  const taken = new Set([...map.npcs.map((n) => k(n.tile)), k(map.spawn)]);
  const npcs: StreetNpc[] = [...map.npcs];
  // Rings round the arrival point, nearest first, skipping the tiles right beside it.
  const spots: GridTile[] = [];
  for (let d = 2; d < 12; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        spots.push({ x: near.x + dx, y: near.y + dy });
      }
  const ok = (t: GridTile) =>
    t.x > 0 &&
    t.y > 0 &&
    t.x < W - 1 &&
    t.y < map.height - 1 &&
    reach.has(k(t)) &&
    !keepOut.has(k(t)) &&
    !taken.has(k(t));
  // Every other ring tile, so two givers never stand shoulder to shoulder.
  let i = 0;
  for (const g of givers) {
    while (i < spots.length && !ok(spots[i] as GridTile)) i++;
    const t = spots[i];
    if (!t) break;
    taken.add(k(t));
    i += 2;
    npcs.push({
      tile: t,
      sprite: g.sprite,
      lineSetId: "zone.quest-giver",
      wander: false,
      name: g.name,
      quest: g.questId,
    });
  }
  return { ...map, npcs };
}
