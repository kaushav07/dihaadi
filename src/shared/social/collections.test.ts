import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { catalog, isEdible, menuAt } from "../shop";
import { generateMarket } from "../world/bazaar";
import { outletsFor } from "../world/outlets";
import { zonesAt } from "../world/zones";
import { BADGES, badgeById, badgeViews, DISHES, dishesEatenAt, type Stamps } from "./collections";

const streets = [
  ...ncrMap.stations.map((s) => ({ kind: "station" as const, id: s.id })),
  ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
  ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
];

const stamps = (s: Partial<Record<keyof Stamps, string[]>>): Stamps => ({
  places: new Set(s.places ?? []),
  zones: new Set(s.zones ?? []),
  dishes: new Set(s.dishes ?? []),
});

describe("Dilli ka Khana", () => {
  it("has unique dishes", () => {
    expect(new Set(DISHES.map((d) => d.id)).size).toBe(DISHES.length);
    expect(DISHES.length).toBeGreaterThanOrEqual(10);
  });

  it("names only outlets in the world data, with something edible on the menu, in some street", () => {
    for (const d of DISHES.filter((x) => x.shop.startsWith("outlet:"))) {
      const street = streets.find((s) => outletsFor(s).some((o) => `outlet:${o.name}` === d.shop));
      expect(street, d.id).toBeDefined();
      if (!street) continue;
      const menu = menuAt(d.shop, { outlets: outletsFor(street), atHub: false });
      expect(menu?.items.some(isEdible), d.id).toBe(true);
    }
  });

  it("names hawkers found in a bazaar reachable from the streets it counts in", () => {
    for (const d of DISHES.filter((x) => x.shop.startsWith("vendor:"))) {
      const vendor = d.shop.slice("vendor:".length);
      expect(catalog.vendors[vendor], d.id).toBeDefined();
      for (const id of d.at) {
        const markets = zonesAt({ kind: "station", id }).filter((z) => z.kind === "market");
        const found = markets.some(
          (z) => z.kind === "market" && generateMarket(z.market).npcs.some((n) => n.name === vendor),
        );
        expect(found, `${d.id} at ${id}`).toBe(true);
      }
    }
  });

  it("names street counters that exist", () => {
    for (const d of DISHES.filter((x) => x.shop.startsWith("street:")))
      expect(catalog.street[d.shop.slice("street:".length)], d.id).toBeDefined();
  });

  it("ticks a dish where it is famous", () => {
    expect(dishesEatenAt("outlet:Paranthe Wali Gali", "chandni-chowk").map((d) => d.id)).toEqual(["parathe"]);
    expect(dishesEatenAt("vendor:Chaat Wala", "chawri-bazaar").map((d) => d.id)).toEqual(["kulle"]);
    expect(dishesEatenAt("vendor:Chaat Wala", "lajpat-nagar")).toEqual([]);
    expect(dishesEatenAt("outlet:McDonald's", "chandni-chowk")).toEqual([]);
  });
});

describe("badges", () => {
  it("has a collector badge per main metro line", () => {
    const lines = ncrMap.lines.filter((l) => !l.branchOf);
    for (const l of lines) expect(badgeById(`metro:${l.id}`)).toBeDefined();
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });

  it("counts stations per line, malls, landmarks and dishes", () => {
    const yellow = ncrMap.lines.find((l) => l.id === "yellow");
    if (!yellow) throw new Error("no yellow line");
    const five = yellow.stations.slice(0, 5).map((id) => `station:${id}`);
    const views = badgeViews(
      stamps({
        places: five,
        zones: ["select-citywalk", "india-gate", "sarojini-nagar-market"],
        dishes: ["parathe", "kulle"],
      }),
    );
    const view = (id: string) => views.find((v) => v.id === id);
    expect(view("metro:yellow")).toMatchObject({ have: 5, met: true });
    expect(view("metro-collector")?.have).toBe(1);
    expect(view("mall-hopper")?.have).toBe(1);
    expect(view("landmark-tourist")?.have).toBe(1);
    expect(view("bazaar-wala")?.have).toBe(1);
    expect(view("khana")).toMatchObject({ have: 2, met: false });
  });

  it("counts a branch's stations for its line and an interchange for every line on it", () => {
    const views = badgeViews(stamps({ places: ["station:vaishali", "station:karkarduma"], zones: [], dishes: [] }));
    const have = (id: string) => views.find((v) => v.id === id)?.have;
    expect(have("metro:blue")).toBe(2);
    expect(have("metro:pink")).toBe(1);
  });
});
