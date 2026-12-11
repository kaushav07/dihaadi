import type { QuestGiver } from "../quests/engine";
import { keepOutTiles } from "./crowd";
import { type GridTile, reachableFrom, type StreetNpc, type WalkMap } from "./neighbourhood";

/**
 * Side quest givers stand a few steps from where the Player arrives, on open reachable tiles
 * that are nobody's and not a doorway, so the "!" over them is the first thing seen. They stay
 * put (and still step aside when pushed past). Same map and givers, same spots.
 */
export function placeGivers<M extends WalkMap>(map: M, givers: QuestGiver[], near: GridTile = map.spawn): M {
  return placeStanding(
    map,
    givers.map((g) => ({ sprite: g.sprite, name: g.name, lineSetId: "zone.quest-giver", quest: g.questId })),
    near,
  );
}

/** A friend standing in the street: who, and which sheet. */
export type StreetFriend = { friendId: string; name: string; sprite: number };

/**
 * Friends who are around stand near the arrival point like quest givers, after them, so the two
 * never share a tile. Same map and friends, same spots.
 */
export function placeFriends<M extends WalkMap>(map: M, friends: StreetFriend[], near: GridTile = map.spawn): M {
  return placeStanding(
    map,
    friends.map((f) => ({ sprite: f.sprite, name: f.name, lineSetId: "zone.friend", friend: f.friendId })),
    near,
  );
}

type Standing = Pick<StreetNpc, "sprite" | "name" | "lineSetId" | "quest" | "friend">;

function placeStanding<M extends WalkMap>(map: M, people: Standing[], near: GridTile): M {
  if (people.length === 0) return map;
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
  // Every other ring tile, so two people never stand shoulder to shoulder.
  let i = 0;
  for (const p of people) {
    while (i < spots.length && !ok(spots[i] as GridTile)) i++;
    const t = spots[i];
    if (!t) break;
    taken.add(k(t));
    i += 2;
    npcs.push({ tile: t, wander: false, ...p });
  }
  return { ...map, npcs };
}
