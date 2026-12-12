import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { shopForNpc } from "../shop";
import {
  doorFront,
  generateNeighbourhood,
  NEIGHBOURHOOD_HEIGHT,
  type Neighbourhood,
  reachableFrom,
  type StreetPlace,
  themeOf,
} from "./neighbourhood";

const at = (n: Neighbourhood, t: { x: number; y: number }) => t.y * n.width + t.x;

/** Checks the rules every neighbourhood must keep, and returns the reachable set. */
function expectPlayable(n: Neighbourhood, label: string): void {
  const size = n.width * n.height;
  expect(n.ground, label).toHaveLength(size);
  expect(n.build, label).toHaveLength(size);
  expect(n.deco, label).toHaveLength(size);
  expect(n.collide, label).toHaveLength(size);
  expect(n.collide[at(n, n.spawn)], `${label}: spawn blocked`).toBe(false);
  // The edge is solid all round.
  for (let x = 0; x < n.width; x++) {
    expect(n.collide[at(n, { x, y: 0 })], label).toBe(true);
    expect(n.collide[at(n, { x, y: n.height - 1 })], label).toBe(true);
  }
  for (let y = 0; y < n.height; y++) {
    expect(n.collide[at(n, { x: 0, y })], label).toBe(true);
    expect(n.collide[at(n, { x: n.width - 1, y })], label).toBe(true);
  }
  const reach = reachableFrom(n, n.spawn);
  for (const door of n.doors) {
    expect(n.collide[at(n, door.tile)], `${label}: door ${door.label} should be solid`).toBe(true);
    expect(reach.has(at(n, doorFront(door))), `${label}: door ${door.label} unreachable`).toBe(true);
  }
  const taken = new Set<number>();
  for (const npc of n.npcs) {
    const k = at(n, npc.tile);
    expect(reach.has(k), `${label}: ${npc.lineSetId} at ${npc.tile.x},${npc.tile.y} unreachable`).toBe(true);
    expect(taken.has(k), `${label}: two NPCs on one tile`).toBe(false);
    expect(k === at(n, n.spawn), `${label}: NPC on the spawn`).toBe(false);
    taken.add(k);
  }
  for (const door of n.doors) expect(taken.has(at(n, doorFront(door))), `${label}: NPC in a doorway`).toBe(false);
}

describe("generateNeighbourhood", () => {
  const places: StreetPlace[] = [
    { kind: "area", id: "laxmi-nagar" },
    { kind: "hub", id: "cyber-city" },
    { kind: "station", id: "rajiv-chowk" },
  ];

  it("is deterministic for the same place", () => {
    for (const place of places) {
      expect(generateNeighbourhood(place, { isHomeArea: true })).toEqual(
        generateNeighbourhood(place, { isHomeArea: true }),
      );
    }
  });

  it("differs between places", () => {
    for (const kind of ["area", "hub", "station"] as const) {
      const a = generateNeighbourhood({ kind, id: "rajiv-chowk" });
      const b = generateNeighbourhood({ kind, id: "cyber-city" });
      expect(a.ground).not.toEqual(b.ground);
    }
  });

  it("follows the place's kind", () => {
    expect(themeOf("area")).toBe("residential");
    expect(themeOf("hub")).toBe("office");
    expect(themeOf("station")).toBe("station");
    for (const place of places) expect(generateNeighbourhood(place).theme).toBe(themeOf(place.kind));
  });

  it("gives only the Home Area a door to Home, with the spawn at it", () => {
    const home = generateNeighbourhood({ kind: "area", id: "laxmi-nagar" }, { isHomeArea: true });
    const homeDoors = home.doors.filter((d) => d.target === "home");
    expect(homeDoors).toHaveLength(1);
    expect(home.spawn).toEqual(doorFront(homeDoors[0] as (typeof homeDoors)[number]));
    const other = generateNeighbourhood({ kind: "area", id: "laxmi-nagar" });
    expect(other.doors.some((d) => d.target === "home")).toBe(false);
  });

  it("has office doors in a hub and the station door at a station", () => {
    const hub = generateNeighbourhood({ kind: "hub", id: "cyber-city" }, { name: "Cyber City" });
    expect(hub.doors.length).toBeGreaterThanOrEqual(2);
    expect(hub.doors.every((d) => d.target === "interior" || d.target === "outlet")).toBe(true);
    expect(hub.doors.filter((d) => d.target === "interior").length).toBeGreaterThanOrEqual(2);
    const station = generateNeighbourhood({ kind: "station", id: "rajiv-chowk" });
    expect(station.doors.some((d) => d.target === "station")).toBe(true);
    expect(station.doors.every((d) => d.target === "station" || d.target === "outlet")).toBe(true);
    expect(station.npcs.length).toBeGreaterThan(2);
  });

  it("names a hub's first towers after the Companies with offices there", () => {
    const hub = generateNeighbourhood({ kind: "hub", id: "udyog-vihar" }, { name: "Udyog Vihar" });
    const towers = hub.doors.filter((d) => d.target === "interior").map((d) => d.label);
    expect(towers).toContain("Macrosoft");
    expect(towers.filter((l) => l.startsWith("Udyog Vihar Tower")).length).toBeGreaterThan(0);
  });

  it("puts a door for each Outlet on a market strip below the base layout", () => {
    const cp = generateNeighbourhood({ kind: "hub", id: "connaught-place" });
    expect(cp.outlets.length).toBeGreaterThan(0);
    expect(cp.height).toBeGreaterThan(NEIGHBOURHOOD_HEIGHT);
    const doors = cp.doors.filter((d) => d.target === "outlet");
    expect(doors.map((d) => d.outlet)).toEqual(cp.outlets.map((_, i) => i));
    expect(doors.map((d) => d.label)).toEqual(cp.outlets.map((o) => o.name));
    expect(doors.map((d) => d.label)).toContain("McDonald's");
    for (const d of doors) expect(d.tile.y).toBeGreaterThanOrEqual(NEIGHBOURHOOD_HEIGHT);
    expect(cp.signs.some((sg) => sg.text.startsWith("McDonald's. "))).toBe(true);
  });

  it("keeps the base size, and no outlet doors, without Outlets", () => {
    const n = generateNeighbourhood({ kind: "hub", id: "connaught-place" }, { outlets: [] });
    expect(n.height).toBe(NEIGHBOURHOOD_HEIGHT);
    expect(n.doors.some((d) => d.target === "outlet")).toBe(false);
  });

  it("fits the most Outlets a place can have, of the widest kinds", () => {
    const outlets = Array.from({ length: 16 }, (_, i) => ({ name: `Mall ${i}`, kind: "mall" as const }));
    const n = generateNeighbourhood({ kind: "area", id: "laxmi-nagar" }, { outlets });
    expectPlayable(n, "sixteen malls");
    expect(n.doors.filter((d) => d.target === "outlet")).toHaveLength(16);
  });

  it("is playable for every place on the map", () => {
    const all: [StreetPlace, boolean][] = [
      ...ncrMap.areas.flatMap((a): [StreetPlace, boolean][] => [
        [{ kind: "area", id: a.id }, true],
        [{ kind: "area", id: a.id }, false],
      ]),
      ...ncrMap.hubs.map((h): [StreetPlace, boolean] => [{ kind: "hub", id: h.id }, false]),
      ...ncrMap.stations.map((s): [StreetPlace, boolean] => [{ kind: "station", id: s.id }, false]),
    ];
    for (const [place, isHomeArea] of all) {
      const n = generateNeighbourhood(place, { isHomeArea });
      expectPlayable(n, `${place.kind}:${place.id}${isHomeArea ? " (home)" : ""}`);
      if (place.kind !== "area" || isHomeArea) expect(n.doors.length, place.id).toBeGreaterThan(0);
    }
  });

  it("is busier round towers and stations than in the colonies", () => {
    const people = (kind: "area" | "hub" | "station", ids: string[]) =>
      ids.reduce((sum, id) => sum + generateNeighbourhood({ kind, id }, { outlets: [] }).npcs.length, 0) / ids.length;
    const areas = people(
      "area",
      ncrMap.areas.slice(0, 8).map((a) => a.id),
    );
    const hubs = people(
      "hub",
      ncrMap.hubs.slice(0, 8).map((h) => h.id),
    );
    const stations = people(
      "station",
      ncrMap.stations.slice(0, 8).map((s) => s.id),
    );
    expect(hubs).toBeGreaterThan(areas);
    expect(stations).toBeGreaterThan(areas);
  });

  it("puts window-shoppers by the shops, facing in", () => {
    const n = generateNeighbourhood({ kind: "station", id: "rajiv-chowk" });
    const lookers = n.npcs.filter((p) => p.lineSetId === "venue.shopper" && !p.wander);
    expect(lookers.length).toBeGreaterThan(0);
    for (const p of lookers) expect(p.facing).toBe("up");
  });
});

describe("the mohalla's regulars", () => {
  it("puts a Sabzi Wala with a thela and the gully cricket kids in a colony street", () => {
    for (const id of ["laxmi-nagar", "noida-sector-50", "gurugram-dlf-phase-3"]) {
      const street = generateNeighbourhood({ kind: "area", id }, { isHomeArea: true });
      const sabzi = street.npcs.find((n) => n.lineSetId === "residential.sabziwala");
      expect(sabzi && shopForNpc(sabzi)).toBe("vendor:Sabzi Wala");
      expect(street.npcs.some((n) => n.lineSetId === "residential.gully-kids")).toBe(true);
    }
  });
});
