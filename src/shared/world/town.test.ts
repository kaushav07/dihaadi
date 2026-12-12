import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { DISTRICTS, type District, districtOf } from "./district";
import { expectPlayable } from "./expect-playable";
import {
  doorFront,
  EMPTY,
  generateNeighbourhood,
  NEIGHBOURHOOD_HEIGHT,
  type Neighbourhood,
  type StreetPlace,
} from "./neighbourhood";
import { OVERHEAD_TILES, T } from "./tiles";

/** Every place on the map, by district. */
const places: StreetPlace[] = [
  ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
  ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
  ...ncrMap.stations.map((s) => ({ kind: "station" as const, id: s.id })),
];
const byDistrict = (d: District, kind?: StreetPlace["kind"]) =>
  places.filter((p) => districtOf(p) === d && (kind === undefined || p.kind === kind));

/** A home Area in each district (Lutyens has none on the map, so one of its stations' ids stands in). */
function homeIn(d: District): Neighbourhood {
  const area = byDistrict(d, "area")[0] ?? { kind: "area" as const, id: "rajiv-chowk" };
  return generateNeighbourhood(area, { isHomeArea: true, outlets: [] });
}

/** How often each tile shows on the base layout, as a share of all tiles shown. */
function histogram(n: Neighbourhood): Map<number, number> {
  const h = new Map<number, number>();
  const cells = n.width * NEIGHBOURHOOD_HEIGHT;
  for (let k = 0; k < cells; k++)
    for (const t of [n.ground[k], n.build[k], n.deco[k]])
      if (t !== undefined && t >= 0) h.set(t, (h.get(t) ?? 0) + 1 / cells);
  return h;
}

function distance(a: Map<number, number>, b: Map<number, number>): number {
  let d = 0;
  for (const t of new Set([...a.keys(), ...b.keys()])) d += Math.abs((a.get(t) ?? 0) - (b.get(t) ?? 0));
  return d;
}

const has = (n: Neighbourhood, tile: number) =>
  n.ground.includes(tile) || n.build.includes(tile) || n.deco.includes(tile);

describe("district layouts", () => {
  it("look different from one district to the next", () => {
    const looks = DISTRICTS.map((d) => [d, histogram(homeIn(d))] as const);
    for (const [i, [a, ha]] of looks.entries())
      for (const [b, hb] of looks.slice(i + 1)) expect(distance(ha, hb), `${a} vs ${b}`).toBeGreaterThan(0.6);
  });

  it("carry each district's landmarks", () => {
    const sig: [District, number[]][] = [
      ["old-delhi", [T.cobbles, T.archDoor, T.haveliRoof]],
      ["lutyens", [T.bungalowWall, T.hedge, T.statue]],
      ["gurugram", [T.mirrorGlass, T.viaductDeck, T.viaductPillar]],
      ["noida", [T.sectorSign, T.redPavers, T.fence]],
      ["greater-noida", [T.sectorSign, T.gulmohar]],
      ["dwarka", [T.societyWall, T.guardCabin, T.apartmentWall]],
      ["ghaziabad", [T.builderWall, T.balcony]],
      ["faridabad", [T.shedWall, T.chimney, T.dust]],
      ["east-delhi", [T.coachingBoard, T.wires]],
    ];
    for (const [d, tiles] of sig) {
      const n = homeIn(d);
      for (const t of tiles) expect(has(n, t), `${d} has tile ${t}`).toBe(true);
    }
  });

  it("let the Player walk under wires and the viaduct, but not through a boom barrier", () => {
    for (const d of DISTRICTS) {
      const n = homeIn(d);
      n.deco.forEach((id, k) => {
        if (OVERHEAD_TILES.has(id) && n.build[k] === EMPTY)
          expect(n.collide[k], `${d} overhead ${id} at ${k}`).toBe(false);
        if (id === T.boomBarrier) expect(n.collide[k], `${d} boom barrier at ${k}`).toBe(true);
      });
    }
    expect(OVERHEAD_TILES.has(T.boomBarrier)).toBe(false);
  });

  it("are the same every time for the same place", () => {
    for (const d of DISTRICTS)
      for (const p of [byDistrict(d, "area")[0], byDistrict(d, "hub")[0], byDistrict(d, "station")[0]]) {
        if (!p) continue;
        expect(generateNeighbourhood(p, { isHomeArea: true })).toEqual(generateNeighbourhood(p, { isHomeArea: true }));
      }
  });

  it("put the Player's home mid-street in every district, with the spawn at its door", () => {
    for (const d of DISTRICTS) {
      const n = homeIn(d);
      const homes = n.doors.filter((x) => x.target === "home");
      expect(homes, d).toHaveLength(1);
      const door = homes[0] as (typeof homes)[number];
      expect(n.spawn, d).toEqual(doorFront(door));
      expect(Math.abs(door.tile.x - 20), `${d}: home near the middle`).toBeLessThanOrEqual(12);
    }
  });

  it("give every hub at least two office towers, tenants first", () => {
    for (const d of DISTRICTS)
      for (const p of byDistrict(d, "hub")) {
        const n = generateNeighbourhood(p, { name: p.id });
        const towers = n.doors.filter((x) => x.target === "interior").map((x) => x.label);
        expect(towers.length, p.id).toBeGreaterThanOrEqual(2);
        expect(
          towers.some((l) => l.startsWith(`${p.id} Tower`)),
          p.id,
        ).toBe(true);
      }
    const udyog = generateNeighbourhood({ kind: "hub", id: "udyog-vihar" }, { name: "Udyog Vihar" });
    expect(udyog.doors.find((x) => x.target === "interior")?.label).toBe("Macrosoft");
  });

  it("keep people off doors, door fronts and anything solid", () => {
    for (const p of places) {
      const n = generateNeighbourhood(p, { isHomeArea: p.kind === "area" });
      expectPlayable(n, `${p.kind}:${p.id}`);
      const fronts = new Set(n.doors.map((x) => doorFront(x)).map((t) => t.y * n.width + t.x));
      const doors = new Set(n.doors.map((x) => x.tile.y * n.width + x.tile.x));
      for (const npc of n.npcs) {
        const k = npc.tile.y * n.width + npc.tile.x;
        expect(n.collide[k], `${p.id}: ${npc.lineSetId} on something solid`).toBe(false);
        expect(fronts.has(k) || doors.has(k), `${p.id}: ${npc.lineSetId} in a doorway`).toBe(false);
      }
    }
  });

  it("never squash a building into a single row", () => {
    for (const p of places) {
      const n = generateNeighbourhood(p, { outlets: [] });
      for (const b of n.buildings) expect(b.h, `${p.kind}:${p.id} at ${b.x},${b.y}`).toBeGreaterThanOrEqual(2);
    }
  });

  it("put the street furniture's signs where the furniture is", () => {
    const n = generateNeighbourhood({ kind: "area", id: "laxmi-nagar" });
    const signAt = (k: number) => n.signs.find((sg) => sg.tile.y * n.width + sg.tile.x === k);
    let checked = 0;
    n.deco.forEach((t, k) => {
      if (t === T.atm || t === T.busStop || t === T.paanShop || t === T.electricPole || t === T.eRickshaw) {
        expect(signAt(k), `sign at ${k}`).toBeDefined();
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(0);
  });
});
