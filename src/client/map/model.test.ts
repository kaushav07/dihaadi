import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { insidePolygon } from "./geometry";
import { buildBoard } from "./model";

describe("buildBoard", () => {
  const board = buildBoard(ncrMap);

  it("grows one island per city", () => {
    expect(board.islands.map((i) => i.cityId).sort()).toEqual(ncrMap.cities.map((c) => c.id).sort());
  });

  it("puts every station and hub on its own city's island", () => {
    const outline = new Map(board.islands.map((i) => [i.cityId, i.outline]));
    for (const s of board.stations) expect(insidePolygon(s, outline.get(s.cityId) ?? []), s.id).toBe(true);
    for (const h of board.hubs) expect(insidePolygon(h, outline.get(h.cityId) ?? []), h.id).toBe(true);
  });

  it("scatters trees and fog on the land", () => {
    for (const island of board.islands) {
      expect(island.trees.length).toBeGreaterThan(0);
      expect(island.fog.length).toBeGreaterThanOrEqual(3);
      for (const t of island.trees) expect(insidePolygon(t, island.outline)).toBe(true);
    }
  });

  it("keeps a city's fog off its neighbours' stations", () => {
    const noida = board.islands.find((i) => i.cityId === "noida");
    const mayurVihar = board.stations.find((s) => s.id === "mayur-vihar-i");
    expect(mayurVihar?.cityId).toBe("delhi");
    for (const f of noida?.fog ?? []) {
      expect(Math.hypot(f.x - (mayurVihar?.x ?? 0), f.y - (mayurVihar?.y ?? 0))).toBeGreaterThan(f.r);
    }
  });

  it("puts each city name clear of the other cities' places", () => {
    for (const island of board.islands) {
      const others = board.stations.filter((s) => s.cityId !== island.cityId);
      const room = Math.min(...others.map((s) => Math.hypot(s.x - island.label.x, s.y - island.label.y)));
      expect(room, island.cityId).toBeGreaterThan(20);
    }
  });

  it("is the same every time", () => {
    expect(buildBoard(ncrMap).islands[0]?.trees).toEqual(board.islands[0]?.trees);
  });

  it("draws every line in its real colour and flags interchanges", () => {
    expect(board.lines).toHaveLength(ncrMap.lines.length);
    const yellow = board.lines.find((l) => l.id === "yellow");
    expect(yellow?.colour).toBe("#FFCC00");
    expect(yellow?.length).toBeGreaterThan(0);
    expect(board.stations.find((s) => s.id === "rajiv-chowk")?.interchange).toBe(true);
    expect(board.landmarks.length).toBeGreaterThan(5);
  });
});
