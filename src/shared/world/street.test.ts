import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { marketHeight } from "./bazaar";
import { expectPlayable } from "./expect-playable";
import { generateNeighbourhood, type StreetPlace } from "./neighbourhood";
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
      for (const npc of s.npcs) expect(npc.lines ?? npcCharacter(npc.lineSetId), npc.lineSetId).toBeDefined();
    }
  });
});
