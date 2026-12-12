import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { walkExits } from "../walks";
import { marketHeight } from "./bazaar";
import { expectPlayable } from "./expect-playable";
import { doorFront, generateNeighbourhood, type StreetPlace } from "./neighbourhood";
import { npcCharacter } from "./npc-lines";
import { generateStreet } from "./street";
import { T } from "./tiles";
import { stripMarketFor, zonesAt } from "./zones";

describe("generateStreet", () => {
  it("is deterministic", () => {
    const place: StreetPlace = { kind: "station", id: "sarojini-nagar" };
    expect(generateStreet(place)).toEqual(generateStreet(place));
  });

  it("puts Sarojini Nagar's market under its street, stalls, hawkers and all", () => {
    const place: StreetPlace = { kind: "station", id: "sarojini-nagar" };
    const base = generateNeighbourhood(place);
    const s = generateStreet(place);
    const market = stripMarketFor("sarojini-nagar");
    if (!market) throw new Error("no market");
    expect(s.height).toBe(base.height - 1 + marketHeight(market));
    expect(s.labels.map((l) => l.text)).toContain("Sarojini Nagar Market");
    expect(
      s.deco.slice(base.height * s.width).filter((t) => t >= T.stallRed && t <= T.chaiCart).length,
    ).toBeGreaterThan(30);
    expect(s.npcs.filter((n) => n.lines && n.tile.y >= base.height).length).toBeGreaterThan(10);
    expect(s.signs.some((sg) => sg.text.startsWith("Sarojini Nagar Market ↓"))).toBe(true);
    // The street's own doors keep their indices.
    expect(s.doors.slice(0, base.doors.length)).toEqual(base.doors);
  });

  it("has a gate in the bottom wall for each Zone nearby", () => {
    const s = generateStreet({ kind: "station", id: "central-secretariat" });
    const gates = s.doors.filter((d) => d.target === "zone");
    expect(gates.map((g) => g.zone)).toEqual(zonesAt({ kind: "station", id: "central-secretariat" }).map((z) => z.id));
    expect(gates.map((g) => g.zone)).toContain("india-gate");
    for (const g of gates) {
      expect(g.tile.y).toBe(s.height - 1);
      expect(g.facing).toBe("up");
      expect(s.deco[g.tile.y * s.width + g.tile.x]).toBe(T.zoneGate);
    }
    expect(s.signs.some((sg) => sg.text.startsWith("India Gate. "))).toBe(true);
  });

  it("is playable everywhere, gates and markets included", () => {
    const places: StreetPlace[] = [
      ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
      ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
      ...ncrMap.stations.map((st) => ({ kind: "station" as const, id: st.id })),
    ];
    for (const place of places) {
      const s = generateStreet(place, { isHomeArea: true });
      expectPlayable(s, `${place.kind}:${place.id}`);
      expect(s.doors.filter((d) => d.target === "zone")).toHaveLength(zonesAt(place).length);
      expect(
        s.doors.filter((d) => d.target === "walk"),
        `${place.kind}:${place.id}`,
      ).toHaveLength(walkExits(`${place.kind}:${place.id}`).length);
      for (const npc of s.npcs) expect(npc.lines ?? npcCharacter(npc.lineSetId), npc.lineSetId).toBeDefined();
    }
  });
});

describe("street exits to the place next door", () => {
  const exitsOf = (place: StreetPlace) =>
    generateStreet(place, { isHomeArea: true }).doors.filter((d) => d.target === "walk");

  it("opens Defence Colony's west edge to South Ex, east to Lajpat Nagar and north to Jangpura", () => {
    const s = generateStreet({ kind: "area", id: "defence-colony" });
    const exits = s.doors.filter((d) => d.target === "walk");
    const by = (key: string) => exits.find((d) => d.walk === key);
    const southEx = by("station:south-extension");
    const lajpat = by("area:lajpat-nagar");
    const jangpura = by("area:jangpura");
    expect(southEx?.tile.x).toBe(0);
    expect(southEx?.facing).toBe("right");
    expect(lajpat?.tile.x).toBe(s.width - 1);
    expect(lajpat?.facing).toBe("left");
    expect(jangpura?.tile.y).toBe(0);
    expect(jangpura?.facing).toBeUndefined();
    for (const d of exits) expect(s.deco[d.tile.y * s.width + d.tile.x]).toBe(T.walkExit);
  });

  it("signposts each exit with an arrow, the name and the walk", () => {
    const s = generateStreet({ kind: "area", id: "lajpat-nagar" });
    const exit = s.doors.find((d) => d.walk === "area:defence-colony");
    if (!exit) throw new Error("no exit");
    expect(exit.label).toBe("← Defence Colony");
    const signs = s.signs.filter((sg) => Math.abs(sg.tile.y - exit.tile.y) === 1 && sg.tile.x === exit.tile.x);
    expect(signs).toHaveLength(2);
    expect(signs[0]?.text).toMatch(/^← Defence Colony\. 1\.5 km paidal, ~19 min\./);
    for (const sg of signs) expect(s.deco[sg.tile.y * s.width + sg.tile.x]).toBe(T.walkSign);
  });

  it("puts a south exit in the bottom wall, clear of the Zone gates", () => {
    const s = generateStreet({ kind: "hub", id: "connaught-place" });
    const janpath = s.doors.find((d) => d.walk === "station:janpath");
    expect(janpath?.tile.y).toBe(s.height - 1);
    expect(janpath?.facing).toBe("up");
    const gates = s.doors.filter((d) => d.target === "zone").map((d) => d.tile.x);
    for (const x of gates) expect(Math.abs(x - (janpath?.tile.x ?? 0))).toBeGreaterThanOrEqual(3);
  });

  it("keeps the street's other doors where they were", () => {
    const place: StreetPlace = { kind: "area", id: "lodhi-colony" };
    const s = generateStreet(place);
    const first = s.doors.findIndex((d) => d.target === "walk");
    expect(first).toBeGreaterThan(0);
    expect(s.doors.slice(first).every((d) => d.target === "walk")).toBe(true);
  });

  it("has no exits where nothing is next door on foot", () => {
    expect(exitsOf({ kind: "station", id: "rithala" })).toEqual([]);
  });

  it("can always reach an exit's front from where the Player arrives", () => {
    const s = generateStreet({ kind: "station", id: "tagore-garden" });
    const exit = s.doors.find((d) => d.walk === "station:rajouri-garden");
    if (!exit) throw new Error("no exit");
    const front = doorFront(exit);
    expect(s.collide[front.y * s.width + front.x]).toBe(false);
  });
});
