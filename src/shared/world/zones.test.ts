import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { landmarks, MAX_GATES, malls, markets, stripMarketFor, zoneById, zones, zonesAt } from "./zones";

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
  it("loads the markets, landmarks and malls", () => {
    expect(markets.length).toBeGreaterThanOrEqual(40);
    expect(landmarks.length).toBeGreaterThanOrEqual(70);
    expect(malls.length).toBeGreaterThanOrEqual(100);
    expect(zones).toHaveLength(markets.length + landmarks.length + malls.length);
  });

  it("has unique ids", () => {
    expect(new Set(zones.map((z) => z.id)).size).toBe(zones.length);
  });

  it("only names stations and places that are on the map", () => {
    for (const z of zones) {
      const near =
        z.kind === "market"
          ? z.market.nearestStationIds
          : z.kind === "mall"
            ? z.mall.nearestStationIds
            : z.landmark.nearestStationIds;
      for (const id of near) expect(stationIds.has(id), `${z.id}: ${id}`).toBe(true);
      if (z.kind === "market" && z.market.placeId) expect(placeIds.has(z.market.placeId), z.id).toBe(true);
      if (z.kind === "mall" && z.mall.placeId) expect(placeIds.has(z.mall.placeId), z.id).toBe(true);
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

  it("opens India Gate from Khan Market and Lodhi Colony too, and Nehru Park from Chanakyapuri", () => {
    expect(zonesAt({ kind: "station", id: "khan-market" }).map((z) => z.id)).toContain("india-gate");
    expect(zonesAt({ kind: "area", id: "lodhi-colony" }).map((z) => z.id)).toContain("india-gate");
    expect(zonesAt({ kind: "area", id: "chanakyapuri" }).map((z) => z.id)).toContain("nehru-park");
    // Still once per street.
    const cs = zonesAt({ kind: "station", id: "central-secretariat" }).map((z) => z.id);
    expect(cs.filter((id) => id === "india-gate")).toHaveLength(1);
  });

  it("only adds gates at stations a landmark is near", () => {
    for (const z of zones)
      if (z.kind === "landmark")
        for (const id of z.landmark.gateAt ?? []) expect(z.landmark.nearestStationIds, z.id).toContain(id);
  });

  it("gives every mall a gate at its nearest station, and at its Area when it names one", () => {
    for (const mall of malls) {
      const station = mall.nearestStationIds[0] as string;
      expect(
        zonesAt({ kind: "station", id: station }).map((z) => z.id),
        mall.id,
      ).toContain(mall.id);
      const area = ncrMap.areas.find((a) => a.id === mall.placeId);
      if (area)
        expect(
          zonesAt({ kind: "area", id: area.id }).map((z) => z.id),
          mall.id,
        ).toContain(mall.id);
    }
    expect(zonesAt({ kind: "area", id: "laxmi-nagar" }).map((z) => z.id)).toContain("v3s-mall");
    expect(zonesAt({ kind: "station", id: "saket" }).map((z) => z.id)).toContain("select-citywalk");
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
