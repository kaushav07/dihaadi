import { describe, expect, it } from "vitest";
import { BUMP_LINES, bumpLinesFor, clearDoorways, keepOutTiles, resolveBump, stepOff, stepToward } from "./crowd";
import { LOCAL_KINDS, localLineSet } from "./locals";
import type { GridTile, StreetNpc, WalkMap } from "./neighbourhood";

const open = () => true;
const shut = () => false;
const only =
  (...tiles: GridTile[]) =>
  (t: GridTile) =>
    tiles.some((o) => o.x === t.x && o.y === t.y);

describe("resolveBump", () => {
  const player = { x: 5, y: 5 };
  const right = { x: 1, y: 0 };
  const npc = { tile: { x: 6, y: 5 }, busy: false };

  it("steps aside, off the Player's way, when there is room", () => {
    const bump = resolveBump(player, right, npc, open);
    expect(bump.kind).toBe("sidestep");
    if (bump.kind === "sidestep") expect(bump.to.x).toBe(6);
  });

  it("tries the other side, then further ahead", () => {
    expect(resolveBump(player, right, npc, only({ x: 6, y: 6 }))).toEqual({ kind: "sidestep", to: { x: 6, y: 6 } });
    expect(resolveBump(player, right, npc, only({ x: 7, y: 5 }))).toEqual({ kind: "sidestep", to: { x: 7, y: 5 } });
  });

  it("never sidesteps onto the Player", () => {
    const bump = resolveBump(player, right, npc, only(player));
    expect(bump).toEqual({ kind: "swap" });
  });

  it("swaps places in a one-tile lane (Delhi crowd style)", () => {
    expect(resolveBump(player, right, npc, shut)).toEqual({ kind: "swap" });
  });

  it("lets the Player squeeze past someone sitting", () => {
    expect(resolveBump(player, right, { ...npc, seated: true }, open)).toEqual({ kind: "squeeze" });
  });

  it("lets the Player squeeze past an animal with nowhere to go", () => {
    expect(resolveBump(player, right, { ...npc, animal: true }, shut)).toEqual({ kind: "squeeze" });
  });

  it("waits for someone mid-step", () => {
    expect(resolveBump(player, right, { ...npc, busy: true }, open)).toEqual({ kind: "wait" });
  });

  it("never leaves the Player stuck", () => {
    for (const who of [npc, { ...npc, seated: true }, { ...npc, animal: true }])
      for (const can of [open, shut])
        expect(["sidestep", "swap", "squeeze"]).toContain(resolveBump(player, right, who, can).kind);
  });
});

function room(): WalkMap {
  // 7x6 room: walls round the edge, a door in the bottom wall at x=3 facing up, and a shop door
  // in the top wall at x=5 (facing down).
  const width = 7;
  const height = 6;
  const collide = Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = Math.floor(i / width);
    return x === 0 || y === 0 || x === width - 1 || y === height - 1;
  });
  return {
    width,
    height,
    ground: [],
    build: [],
    deco: [],
    collide,
    buildings: [],
    doors: [
      { tile: { x: 3, y: 5 }, target: "exit", label: "Exit", facing: "up" },
      { tile: { x: 5, y: 0 }, target: "outlet", label: "Shop" },
    ],
    npcs: [],
    signs: [],
    spawn: { x: 1, y: 1 },
  };
}

const person = (x: number, y: number): StreetNpc => ({ tile: { x, y }, sprite: 0, lineSetId: "a", wander: true });

describe("keepOutTiles", () => {
  it("covers every door and the tile in front of it", () => {
    const keep = keepOutTiles(room());
    expect([...keep].sort((a, b) => a - b)).toEqual([5, 12, 31, 38].sort((a, b) => a - b));
  });
});

describe("clearDoorways", () => {
  it("moves people off door fronts onto a free tile nearby", () => {
    const m = room();
    m.npcs = [person(3, 4), person(5, 1), person(2, 2)];
    const out = clearDoorways(m);
    const keep = keepOutTiles(m);
    for (const n of out) expect(keep.has(n.tile.y * m.width + n.tile.x)).toBe(false);
    expect(out[2]).toEqual(m.npcs[2]);
    expect(Math.abs((out[0] as StreetNpc).tile.x - 3) + Math.abs((out[0] as StreetNpc).tile.y - 4)).toBe(1);
    const keys = out.map((n) => n.tile.y * m.width + n.tile.x);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keeps everyone (indices stay valid) and never uses the spawn", () => {
    const m = room();
    m.npcs = [person(3, 4), person(5, 1)];
    const out = clearDoorways(m);
    expect(out).toHaveLength(2);
    for (const n of out) expect(n.tile).not.toEqual(m.spawn);
  });
});

describe("stepToward / stepOff", () => {
  it("heads home along the longer axis first", () => {
    expect(stepToward({ x: 0, y: 0 }, { x: 3, y: 1 }, open)).toEqual({ x: 1, y: 0 });
    expect(stepToward({ x: 0, y: 0 }, { x: 1, y: 3 }, open)).toEqual({ x: 0, y: 1 });
    expect(stepToward({ x: 0, y: 0 }, { x: 3, y: 1 }, only({ x: 0, y: 1 }))).toEqual({ x: 0, y: 1 });
    expect(stepToward({ x: 0, y: 0 }, { x: 0, y: 0 }, open)).toBeNull();
  });

  it("finds any way off a doorway", () => {
    expect(stepOff({ x: 2, y: 2 }, only({ x: 1, y: 2 }))).toEqual({ x: -1, y: 0 });
    expect(stepOff({ x: 2, y: 2 }, shut)).toBeNull();
  });
});

describe("bumpLinesFor", () => {
  it("lets locals grumble in their own voice, and everyone else in Delhi's", () => {
    expect(bumpLinesFor("local.porter")).toContain("Bachke! Bojh hai sar pe!");
    expect(bumpLinesFor("zone.shopper")).toBe(BUMP_LINES);
    for (const kind of LOCAL_KINDS) expect(bumpLinesFor(localLineSet(kind)).length, kind).toBeGreaterThan(0);
    for (const kind of LOCAL_KINDS) expect(bumpLinesFor(localLineSet(kind)), kind).not.toBe(BUMP_LINES);
  });
});
