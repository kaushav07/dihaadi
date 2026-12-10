import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { ncrMap } from "../map";
import { outletKindSchema } from "../schema/world";
import { doorFront, generateNeighbourhood, reachableFrom } from "./neighbourhood";
import { npcCharacter } from "./npc-lines";
import { outlets } from "./outlets";
import { generateVenue, type OfficeVenue, officeStyle, type Venue } from "./venue";

const at = (v: Venue, t: { x: number; y: number }) => t.y * v.width + t.x;

/** The rules every room keeps: solid walls, one exit at the bottom, everyone reachable or served over a counter. */
function expectPlayable(v: Venue, label: string): void {
  const size = v.width * v.height;
  for (const layer of [v.ground, v.build, v.deco, v.collide]) expect(layer, label).toHaveLength(size);
  for (let x = 0; x < v.width; x++) {
    expect(v.collide[at(v, { x, y: 0 })], label).toBe(true);
    expect(v.collide[at(v, { x, y: v.height - 1 })], label).toBe(true);
  }
  for (let y = 0; y < v.height; y++) {
    expect(v.collide[at(v, { x: 0, y })], label).toBe(true);
    expect(v.collide[at(v, { x: v.width - 1, y })], label).toBe(true);
  }
  const exits = v.doors.filter((d) => d.target === "exit");
  expect(exits, label).toHaveLength(1);
  const exit = exits[0] as (typeof exits)[number];
  expect(exit.tile.y, label).toBe(v.height - 1);
  expect(doorFront(exit), label).toEqual(v.spawn);
  expect(v.collide[at(v, v.spawn)], `${label}: spawn blocked`).toBe(false);
  const reach = reachableFrom(v, v.spawn);
  const taken = new Set<number>();
  for (const npc of v.npcs) {
    const k = at(v, npc.tile);
    expect(npcCharacter(npc.lineSetId), npc.lineSetId).toBeDefined();
    expect(taken.has(k), `${label}: two people on one tile`).toBe(false);
    expect(k === at(v, v.spawn), `${label}: someone on the spawn`).toBe(false);
    expect(v.collide[k], `${label}: ${npc.lineSetId} inside furniture`).toBe(false);
    taken.add(k);
    if (reach.has(k)) continue;
    // Staff behind a counter: talked to across it, from the tile in front of the counter.
    const across = at(v, { x: npc.tile.x, y: npc.tile.y + 2 });
    expect(npc.wander, `${label}: ${npc.lineSetId} wanders where nobody can reach`).toBe(false);
    expect(v.collide[at(v, { x: npc.tile.x, y: npc.tile.y + 1 })], `${label}: ${npc.lineSetId}`).toBe(true);
    expect(reach.has(across), `${label}: ${npc.lineSetId} at ${npc.tile.x},${npc.tile.y} unreachable`).toBe(true);
  }
  // At least most of the floor is walkable: nothing is walled off by accident.
  let open = 0;
  for (let k = 0; k < size; k++) if (!v.collide[k]) open++;
  expect(reach.size / open, `${label}: floor cut off`).toBeGreaterThan(0.6);
}

describe("generateVenue", () => {
  it("is deterministic", () => {
    const spec = { kind: "outlet" as const, outlet: { name: "McDonald's", kind: "qsr" as const }, seed: "hub:cp:0" };
    expect(generateVenue(spec)).toEqual(generateVenue(spec));
    const office = { kind: "office" as const, label: "Cyber City Tower A" };
    expect(generateVenue(office)).toEqual(generateVenue(office));
  });

  it("lays out every kind of Outlet playably, with the name on the wall", () => {
    for (const kind of outletKindSchema.options) {
      for (const seed of ["a", "b", "c"]) {
        const v = generateVenue({ kind: "outlet", outlet: { name: `Test ${kind}`, kind }, seed });
        expectPlayable(v, `${kind}/${seed}`);
        expect(v.title).toBe(`Test ${kind}`);
        expect(v.style).toBe(kind);
        expect(v.plaque.x + v.plaque.w).toBeLessThanOrEqual(v.width);
      }
    }
  });

  it("is playable for every listed Outlet", () => {
    for (const [id, list] of Object.entries(outlets))
      list.forEach((outlet, i) => {
        expectPlayable(generateVenue({ kind: "outlet", outlet, seed: `${id}:${i}` }), `${id}: ${outlet.name}`);
      });
  });

  it("gives the five Companies their signature offices", () => {
    const style = (company: string) => officeStyle({ kind: "office", label: company, company });
    expect(style("toggle")).toBe("startup");
    expect(style("macrosoft")).toBe("cubicles");
    expect(style("infosus")).toBe("training");
    expect(style("zomatoe")).toBe("startup");
    expect(style("delight")).toBe("consulting");
  });

  it("makes towers differ from one another", () => {
    const hub = generateNeighbourhood({ kind: "hub", id: "cyber-city" }, { name: "Cyber City" });
    const towers = hub.doors.filter((d) => d.target === "interior");
    const rooms = towers.map((d) => generateVenue({ kind: "office", label: d.label }));
    const shapes = new Set(rooms.map((r) => JSON.stringify([r.width, r.height, r.deco])));
    expect(shapes.size).toBe(rooms.length);
  });

  it("is playable for every tower on the map", () => {
    for (const h of ncrMap.hubs) {
      const hub = generateNeighbourhood({ kind: "hub", id: h.id }, { name: h.name, outlets: [] });
      for (const d of hub.doors.filter((door) => door.target === "interior")) {
        const company = companies.find((c) => c.name === d.label && c.officeHubId === h.id);
        const spec: OfficeVenue = { kind: "office", label: d.label, ...(company ? { company: company.id } : {}) };
        const v = generateVenue(spec);
        expectPlayable(v, `${h.id}: ${d.label} (${v.style})`);
      }
    }
  });
});
