import type { StreetNpc } from "../world/neighbourhood";
import { T } from "../world/tiles";
import { type Friend, type FriendId, friendsHere } from "./friends";

/** Friends who keep to the office in work hours: they sit at its chai point, not out in the street. */
export const OFFICE_FRIENDS: readonly FriendId[] = ["ritika"];

type Tile = { x: number; y: number };

/** The friends in a hub's street now: everyone who is here except those inside at the office. */
export function streetFriends(friends: readonly Friend[], place: string): Friend[] {
  return place.startsWith("hub:") ? friends.filter((f) => !OFFICE_FRIENDS.includes(f.id)) : [...friends];
}

/** The friends inside a hub's office at this hour and weekday, office buddies first. */
export function officeFriends(hubId: string, hour: number, weekday: number): Friend[] {
  const here = friendsHere({ place: `hub:${hubId}`, homeAreaId: "", hour, weekday });
  const rank = (f: Friend) => (OFFICE_FRIENDS.includes(f.id) ? 0 : 1);
  return here.sort((a, b) => rank(a) - rank(b));
}

/**
 * Who of the friends seated at a hub's chai point has gone home by this hour and weekday: their
 * hours ended while the Player stayed on (Ritika leaves at 19:00).
 */
export function friendsLeaving(seated: readonly FriendId[], hubId: string, hour: number, weekday: number): FriendId[] {
  const still = new Set(officeFriends(hubId, hour, weekday).map((f) => f.id));
  return seated.filter((id) => !still.has(id));
}

export type ChaiPoint = {
  /** Furniture (tileset ids) to put down, solid. */
  furniture: { id: number; tile: Tile }[];
  /** Where each friend sits, on a stool or a chair, facing the room. */
  seats: { friendId: FriendId; tile: Tile; seat: number }[];
};

/**
 * The office's chai point, laid out from the spawn tile (the room's bottom middle, by the door):
 * a coffee machine, the chai counter and a water cooler along the bottom wall to the right, and a
 * stool or a chair in front of it for each friend there, office buddy at the counter.
 */
export function chaiPoint(spawn: Tile, friends: readonly FriendId[]): ChaiPoint {
  const row = spawn.y + 1;
  const furniture = [
    { id: T.coffeeMachine, tile: { x: spawn.x + 6, y: row } },
    { id: T.chaiCounter, tile: { x: spawn.x + 7, y: row } },
    { id: T.waterCooler, tile: { x: spawn.x + 8, y: row } },
  ];
  const spots = [spawn.x + 7, spawn.x + 5, spawn.x + 8];
  const seats = friends.slice(0, spots.length).map((friendId, i) => ({
    friendId,
    tile: { x: spots[i] as number, y: spawn.y },
    seat: i === 0 ? T.addaStool : T.addaChair,
  }));
  return { furniture, seats };
}

/**
 * Friends in a generated office tower: each one on a seat of its chai point (the office buddy
 * first, on the stool at the counter), seated and facing the room. Talking to one opens what you
 * can do together, as in the street. Seats someone already sits on are skipped.
 */
export function seatOfficeFriends<M extends { npcs: StreetNpc[] }>(
  room: M,
  seats: readonly Tile[],
  friends: readonly Pick<Friend, "id" | "name" | "sprite">[],
): M {
  const taken = new Set(room.npcs.map((n) => `${n.tile.x},${n.tile.y}`));
  const free = seats.filter((s) => !taken.has(`${s.x},${s.y}`));
  const seated: StreetNpc[] = friends.slice(0, free.length).map((f, i) => ({
    tile: { ...(free[i] as Tile) },
    sprite: f.sprite,
    name: f.name,
    lineSetId: "zone.friend",
    wander: false,
    seated: true,
    facing: "down",
    friend: f.id,
  }));
  return seated.length === 0 ? room : { ...room, npcs: [...room.npcs, ...seated] };
}
