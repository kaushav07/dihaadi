import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { LANDMARKS } from "./landmarks";

describe("LANDMARKS", () => {
  const stations = new Set(ncrMap.stations.map((s) => s.id));
  it("each sits beside a real station", () => {
    for (const l of LANDMARKS) expect(stations.has(l.near), l.near).toBe(true);
  });
  it("have unique ids and a fact", () => {
    expect(new Set(LANDMARKS.map((l) => l.id)).size).toBe(LANDMARKS.length);
    for (const l of LANDMARKS) expect(l.fact.length).toBeGreaterThan(5);
  });
});
