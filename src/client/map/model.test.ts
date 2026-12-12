import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { insidePolygon } from "./geometry";
import { buildBoard, clashes, FOG_PIN_CLEAR, ISLAND_GAP } from "./model";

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

  it("keeps a strait of sea between neighbouring islands", () => {
    for (const a of board.islands)
      for (const b of board.islands) {
        if (a === b) continue;
        const inside = a.outline.filter((p) => insidePolygon(p, b.outline));
        expect(inside, `${a.cityId} coast inside ${b.cityId}`).toEqual([]);
        // Coasts never touch; where stations allow, a full strait of sea runs between.
        const gap = Math.min(...a.outline.flatMap((p) => b.outline.map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
        expect(gap, `${a.cityId} to ${b.cityId}`).toBeGreaterThan(2);
      }
  });

  it("scatters trees and fog on the land", () => {
    for (const island of board.islands) {
      expect(island.trees.length).toBeGreaterThan(0);
      expect(island.fog.length).toBeGreaterThanOrEqual(3);
      for (const t of island.trees) expect(insidePolygon(t, island.outline)).toBe(true);
    }
  });

  it("rims the fog along the coast with one lock label on the land", () => {
    for (const island of board.islands) {
      expect(insidePolygon(island.lock, island.outline), island.cityId).toBe(true);
      for (const f of island.fog) {
        const coast = Math.min(...island.outline.map((p) => Math.hypot(p.x - f.x, p.y - f.y)));
        expect(coast, island.cityId).toBeLessThan(f.r);
      }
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

  it("keeps every fog puff inside its own state, clear of zoomed-out border pins", () => {
    for (const island of board.islands) {
      const others = [
        ...board.stations.filter((s) => s.cityId !== island.cityId),
        ...board.hubs.filter((h) => h.cityId !== island.cityId),
      ];
      const coasts = board.islands.filter((i) => i !== island).flatMap((i) => i.outline);
      for (const f of island.fog) {
        for (const s of others)
          expect(Math.hypot(f.x - s.x, f.y - s.y) - f.r, s.id).toBeGreaterThanOrEqual(FOG_PIN_CLEAR - 0.1);
        for (const q of coasts)
          expect(Math.hypot(f.x - q.x, f.y - q.y) - f.r).toBeGreaterThanOrEqual(ISLAND_GAP / 2 - 0.1);
      }
    }
  });

  it("puts each city name clear of the other cities' places", () => {
    for (const island of board.islands) {
      const others = board.stations.filter((s) => s.cityId !== island.cityId);
      const room = Math.min(...others.map((s) => Math.hypot(s.x - island.label.x, s.y - island.label.y)));
      expect(room, island.cityId).toBeGreaterThan(20);
    }
  });

  it("never puts two city names on top of each other", () => {
    const names = board.islands.map((i) => ({ id: i.cityId, ...i.label, halfWidth: i.name.length * 8 }));
    for (const a of names)
      for (const b of names) if (a.id < b.id) expect(clashes(a, b), `${a.id} / ${b.id}`).toBe(false);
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

  it("pins every mall near its station", () => {
    expect(board.malls.length).toBeGreaterThanOrEqual(100);
    const v3s = board.malls.find((m) => m.id === "v3s-mall");
    const station = board.stations.find((s) => s.id === "nirman-vihar");
    expect(v3s && station && Math.hypot(v3s.x - station.x, v3s.y - station.y)).toBeLessThan(8);
  });
});
