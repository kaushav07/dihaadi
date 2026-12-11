import { describe, expect, it } from "vitest";
import { shopForNpc, shopItem } from "../shop";
import { expectPlayable } from "./expect-playable";
import { generateMall } from "./mall";
import { mallPlan, openMallShops } from "./mall-shops";
import { T } from "./tiles";
import { generateZone } from "./zone";
import { malls } from "./zones";

const byId = (id: string) => malls.find((m) => m.id === id) ?? (malls[0] as (typeof malls)[number]);

describe("generateMall", () => {
  it("makes every mall in the data a playable zone", () => {
    for (const mall of malls) {
      const map = generateZone(mall.id);
      expect(map, mall.id).not.toBeNull();
      if (map) expectPlayable(map, mall.id);
    }
  });

  it("is the same map every time", () => {
    const mall = byId("select-citywalk");
    expect(generateMall(mall)).toEqual(generateMall(mall));
  });

  it("grows with the mall's size", () => {
    const h = (id: string) => generateMall(byId(id)).height;
    expect(h("dlf-mall-of-india")).toBeGreaterThan(h("logix-city-centre"));
    expect(h("logix-city-centre")).toBeGreaterThan(h("d-mall-rohini"));
  });

  it("has a frisking gate, shop names, a food court and the multiplex", () => {
    const map = generateMall(byId("select-citywalk"));
    expect(map.deco).toContain(T.metalDetector);
    expect(map.deco).toContain(T.foodStall);
    expect(map.build).toContain(T.boxOffice);
    expect(map.deco).toContain(T.escalator);
    const text = map.labels.map((l) => l.text);
    expect(text).toContain("Shoppers Stop");
    expect(text).toContain("PVR");
    expect(map.npcs.some((n) => n.lineSetId === "zone.mall-guard")).toBe(true);
  });

  it("looks different from mall to mall", () => {
    const floors = new Set(malls.slice(0, 30).map((m) => generateMall(m).ground[42 * 40 + 20] ?? 0));
    expect(floors.size).toBeGreaterThan(1);
  });

  it("leaves a dead mall shuttered and dusty, with one shop still open", () => {
    const mall = byId("parsvnath-inderlok");
    expect(mall.status).toBe("dead");
    const map = generateMall(mall);
    expect(map.ground).toContain(T.mallFloorDusty);
    expect(map.deco).toContain(T.cobweb);
    expect(openMallShops(mall)).toHaveLength(1);
    expect(map.npcs.some((n) => n.lineSetId === "zone.mall-ghost-guard")).toBe(true);
    expect(map.npcs.filter((n) => n.lineSetId === "zone.mall-shopper")).toHaveLength(0);
  });

  it("opens a door into every open shop, keeps counters at the food court and cinema, and none at a shutter", () => {
    for (const mall of malls) {
      const map = generateMall(mall);
      const open = openMallShops(mall);
      const fronts = open.filter((s) => !["food", "cafe", "multiplex", "snacks"].includes(s.category));
      const doors = map.doors.filter((d) => d.target === "shop").map((d) => d.shop);
      expect(new Set(doors), mall.id).toEqual(new Set(fronts.map((s) => s.name)));
      const sellers = map.npcs.map((n) => shopForNpc(n)).filter((s): s is string => s !== null);
      const counters = open
        .filter((s) => !fronts.includes(s))
        .map((s) => (s.category === "multiplex" ? `cinema:${mall.id}` : `mall:${mall.id}/${s.name}`));
      expect(new Set(sellers), mall.id).toEqual(new Set(counters));
      const hall = map.doors.some((d) => d.target === "hall");
      expect(hall, mall.id).toBe(Boolean(mall.multiplex) && mall.status !== "dead");
    }
  });
});

describe("mallPlan", () => {
  it("keeps anchors and real brands, and never repeats a shop", () => {
    for (const mall of malls) {
      const plan = mallPlan(mall);
      const names = plan.floors.flat(2).map((s) => s.name);
      expect(new Set(names).size, mall.id).toBe(names.length);
      for (const shop of plan.floors.flat(2)) {
        expect(shop.x, mall.id).toBeGreaterThanOrEqual(1);
        expect(shop.x + shop.w - 1, mall.id).toBeLessThanOrEqual(38);
      }
    }
    const moi = mallPlan(byId("dlf-mall-of-india"))
      .floors.flat(2)
      .map((s) => s.name);
    expect(moi).toEqual(expect.arrayContaining(["Marks & Spencer", "Lifestyle", "Shoppers Stop", "Zara", "H&M"]));
  });

  it("closes Big Bazaar wherever it was", () => {
    for (const mall of malls)
      for (const shop of mallPlan(mall).floors.flat(2))
        if (shop.name === "Big Bazaar") expect(shop.open, mall.id).toBe(false);
  });

  it("sells real catalog items at every open counter (the box office sells seats instead)", async () => {
    const { mallMenuIds } = await import("../shop");
    for (const mall of malls)
      for (const shop of openMallShops(mall)) {
        const ids = mallMenuIds(shop);
        if (shop.category === "multiplex") {
          expect(ids).toEqual([]);
          continue;
        }
        expect(ids.length, `${mall.id} ${shop.name}`).toBeGreaterThan(0);
        for (const id of ids) expect(shopItem(id), id).toBeDefined();
      }
  });
});
