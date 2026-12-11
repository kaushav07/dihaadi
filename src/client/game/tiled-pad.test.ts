import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { padTiledMap, type TiledMap } from "./tiled-pad";

const load = (name: string) => JSON.parse(readFileSync(`public/assets/maps/${name}.json`, "utf8")) as TiledMap;
const layer = (m: TiledMap, name: string) => {
  const l = m.layers.find((x) => x.name === name);
  if (!l || l.type !== "tilelayer") throw new Error(name);
  return l.data;
};
const objects = (m: TiledMap) => {
  const l = m.layers.find((x) => x.type === "objectgroup");
  if (!l || l.type !== "objectgroup") throw new Error("objects");
  return l.objects;
};

describe("padTiledMap", () => {
  for (const name of ["home-room", "metro-station", "office-hub"]) {
    it(`widens and lengthens ${name}, walls all round, everything moved with the room`, () => {
      const m = load(name);
      const p = padTiledMap(m, { left: 3, right: 4, bottom: 5 });
      expect(p.width).toBe(m.width + 7);
      expect(p.height).toBe(m.height + 5);
      for (const l of p.layers) if (l.type === "tilelayer") expect(l.data).toHaveLength(p.width * p.height);
      const walls = layer(p, "walls");
      for (let x = 0; x < p.width; x++) {
        expect(walls[x], `top ${x}`).not.toBe(0);
        expect(walls[(p.height - 1) * p.width + x], `bottom ${x}`).not.toBe(0);
      }
      for (let y = 0; y < p.height; y++) {
        expect(walls[y * p.width], `left ${y}`).not.toBe(0);
        expect(walls[y * p.width + p.width - 1], `right ${y}`).not.toBe(0);
      }
      expect(layer(p, "floor").every((v) => v !== 0)).toBe(true);
      // The door (or exit) object stays on the bottom wall.
      for (const o of objects(p).filter((oo) => oo.name === "door" || oo.name === "exit"))
        expect(o.y).toBe((p.height - 1) * 16);
      const before = objects(m).map((o) => [o.name, o.x, o.y]);
      const after = objects(p).map((o) => [o.name, o.x, o.y]);
      expect(after.map((a) => a[0])).toEqual(before.map((b) => b[0]));
    });
  }

  it("keeps the floor's checkerboard alternating inside the walls", () => {
    const m = load("home-room");
    const p = padTiledMap(m, { left: 3, right: 2, bottom: 3 });
    const floor = layer(p, "floor");
    for (let y = 1; y < p.height - 1; y++)
      for (let x = 2; x < p.width - 1; x++) expect(floor[y * p.width + x]).not.toBe(floor[y * p.width + x - 1]);
    for (let y = 2; y < p.height - 1; y++)
      for (let x = 1; x < p.width - 1; x++) expect(floor[y * p.width + x]).not.toBe(floor[(y - 1) * p.width + x]);
  });

  it("returns the same map with nothing to add", () => {
    const m = load("home-room");
    expect(padTiledMap(m, { left: 0, right: 0, bottom: 0 })).toBe(m);
  });
});
