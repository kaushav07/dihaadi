import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { MAX_OUTLETS, outlets, outletsFor } from "./outlets";

describe("outlets", () => {
  it("only lists places that are on the map", () => {
    const ids = new Set([...ncrMap.areas, ...ncrMap.hubs, ...ncrMap.stations].map((p) => p.id));
    for (const id of Object.keys(outlets)) expect(ids.has(id), id).toBe(true);
  });

  it("gives a place its own Outlets", () => {
    const cp = outletsFor({ kind: "hub", id: "connaught-place" });
    expect(cp.map((o) => o.name)).toContain("McDonald's");
  });

  it("gives a station without its own list the Outlets of the places it serves", () => {
    const names = outletsFor({ kind: "station", id: "rajiv-chowk" }).map((o) => o.name);
    expect(names).toContain("McDonald's");
    expect(new Set(names).size).toBe(names.length);
  });

  it("never gives more than the cap, and never repeats a name", () => {
    const places = [
      ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
      ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
      ...ncrMap.stations.map((s) => ({ kind: "station" as const, id: s.id })),
    ];
    for (const place of places) {
      const list = outletsFor(place);
      expect(list.length).toBeLessThanOrEqual(MAX_OUTLETS);
      expect(new Set(list.map((o) => o.name)).size, place.id).toBe(list.length);
    }
  });

  it("is empty for a place nobody listed", () => {
    expect(outletsFor({ kind: "area", id: "nowhere-at-all" })).toEqual([]);
  });
});
