import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { landmarks, MAX_GATES, markets, stripMarketFor, zoneById, zones, zonesAt } from "./zones";

const stationIds = new Set(ncrMap.stations.map((s) => s.id));
const placeIds = new Set([...ncrMap.areas, ...ncrMap.hubs, ...ncrMap.stations].map((p) => p.id));

function everyStreet(): { kind: "area" | "hub" | "station"; id: string }[] {
  return [
    ...ncrMap.stations.map((p) => ({ kind: "station" as const, id: p.id })),
    ...ncrMap.hubs.map((p) => ({ kind: "hub" as const, id: p.id })),
    ...ncrMap.areas.map((p) => ({ kind: "area" as const, id: p.id })),
  ];
}

describe("zones", () => {
  it("loads the markets and landmarks", () => {
    expect(markets.length).toBeGreaterThanOrEqual(40);
    expect(landmarks.length).toBeGreaterThanOrEqual(70);
    expect(zones).toHaveLength(markets.length + landmarks.length);
  });

  it("has unique ids", () => {
    expect(new Set(zones.map((z) => z.id)).size).toBe(zones.length);
  });

  it("only names stations and places that are on the map", () => {
    for (const z of zones) {
      const near = z.kind === "market" ? z.market.nearestStationIds : z.landmark.nearestStationIds;
      for (const id of near) expect(stationIds.has(id), `${z.id}: ${id}`).toBe(true);
      if (z.kind === "market" && z.market.placeId) expect(placeIds.has(z.market.placeId), z.id).toBe(true);
    }
  });

  it("finds a zone by id", () => {
    expect(zoneById("india-gate")?.name).toBe("India Gate");
    expect(zoneById("sarojini-nagar-market")?.kind).toBe("market");
    expect(zoneById("nope")).toBeUndefined();
  });

  it("fills Sarojini Nagar's own street with its market", () => {
    expect(stripMarketFor("sarojini-nagar")?.id).toBe("sarojini-nagar-market");
    expect(stripMarketFor("rajiv-chowk")).toBeUndefined();
    expect(zonesAt({ kind: "station", id: "sarojini-nagar" }).map((z) => z.id)).not.toContain("sarojini-nagar-market");
  });

  it("puts a landmark's gate at its nearest station", () => {
    expect(zonesAt({ kind: "station", id: "central-secretariat" }).map((z) => z.id)).toContain("india-gate");
    expect(zonesAt({ kind: "station", id: "janpath" }).map((z) => z.id)).toContain("tibetan-market-janpath");
  });

  it("can reach every zone from some street, with a few gates per street at most", () => {
    const reached = new Set<string>();
    for (const place of everyStreet()) {
      const here = zonesAt(place);
      expect(here.length).toBeLessThanOrEqual(MAX_GATES);
      for (const z of here) reached.add(z.id);
      const strip = stripMarketFor(place.id);
      if (strip) reached.add(strip.id);
    }
    expect(zones.filter((z) => !reached.has(z.id)).map((z) => z.id)).toEqual([]);
  });
});
