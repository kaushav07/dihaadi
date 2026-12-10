import { expect } from "vitest";
import { doorFront, reachableFrom, type WalkMap } from "./neighbourhood";

/**
 * Test helper: the rules every walkable map keeps. Layers the right size, the edge solid all
 * round, the spawn free, every door solid with its front reachable, every NPC reachable and on
 * a tile of their own, nobody on the spawn or in a doorway.
 */
export function expectPlayable(n: WalkMap, label: string): void {
  const at = (t: { x: number; y: number }) => t.y * n.width + t.x;
  const size = n.width * n.height;
  expect(n.ground, label).toHaveLength(size);
  expect(n.build, label).toHaveLength(size);
  expect(n.deco, label).toHaveLength(size);
  expect(n.collide, label).toHaveLength(size);
  expect(n.collide[at(n.spawn)], `${label}: spawn blocked`).toBe(false);
  for (let x = 0; x < n.width; x++) {
    expect(n.collide[at({ x, y: 0 })], `${label}: top edge open at ${x}`).toBe(true);
    expect(n.collide[at({ x, y: n.height - 1 })], `${label}: bottom edge open at ${x}`).toBe(true);
  }
  for (let y = 0; y < n.height; y++) {
    expect(n.collide[at({ x: 0, y })], `${label}: left edge open at ${y}`).toBe(true);
    expect(n.collide[at({ x: n.width - 1, y })], `${label}: right edge open at ${y}`).toBe(true);
  }
  const reach = reachableFrom(n, n.spawn);
  for (const door of n.doors) {
    expect(n.collide[at(door.tile)], `${label}: door ${door.label} should be solid`).toBe(true);
    expect(reach.has(at(doorFront(door))), `${label}: door ${door.label} unreachable`).toBe(true);
  }
  const taken = new Set<number>();
  for (const npc of n.npcs) {
    const k = at(npc.tile);
    expect(reach.has(k), `${label}: ${npc.lineSetId} at ${npc.tile.x},${npc.tile.y} unreachable`).toBe(true);
    expect(taken.has(k), `${label}: two NPCs on one tile`).toBe(false);
    expect(k === at(n.spawn), `${label}: NPC on the spawn`).toBe(false);
    taken.add(k);
  }
  for (const door of n.doors) expect(taken.has(at(doorFront(door))), `${label}: NPC in a doorway`).toBe(false);
}
