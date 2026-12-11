import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { shopForNpc } from "../shop";
import { generateNeighbourhood, reachableFrom, type StreetPlace } from "./neighbourhood";
import { T } from "./tiles";

const places: StreetPlace[] = [
  ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
  ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
  ...ncrMap.stations.map((s) => ({ kind: "station" as const, id: s.id })),
];

describe("street booths", () => {
  it("puts a Mother Dairy booth and a medical store in every neighbourhood, with someone to buy from", () => {
    for (const place of places) {
      const hood = generateNeighbourhood(place);
      for (const [tile, shop] of [
        [T.milkBooth, "street:mother-dairy"],
        [T.chemistBooth, "street:chemist"],
      ] as const) {
        const at = hood.deco.indexOf(tile);
        expect(at, `${place.kind}:${place.id} ${shop}`).toBeGreaterThanOrEqual(0);
        const x = at % hood.width;
        const y = Math.floor(at / hood.width);
        const keeper = hood.npcs.find((n) => n.tile.x === x && n.tile.y === y - 1);
        expect(keeper && shopForNpc(keeper)).toBe(shop);
        // The Player can walk up to the counter.
        expect(reachableFrom(hood, hood.spawn).has((y + 1) * hood.width + x)).toBe(true);
      }
    }
  });
});
