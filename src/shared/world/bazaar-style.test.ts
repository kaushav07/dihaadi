import { describe, expect, it } from "vitest";
import { catalog, menuAt } from "../shop";
import { generateMarket, goodsFor } from "./bazaar";
import { BAZAAR_STYLES, bazaarStyle, STYLED_MARKETS } from "./bazaar-style";
import { T } from "./tiles";
import { markets } from "./zones";

const market = (id: string) => {
  const m = markets.find((x) => x.id === id);
  if (!m) throw new Error(`${id} missing from the market data`);
  return m;
};

/** The vendors of every hawker a market's map has. */
const hawkersOf = (id: string) =>
  new Set(
    generateMarket(market(id))
      .npcs.filter((n) => n.lineSetId === "zone.shopper" && !n.wander)
      .map((n) => n.name),
  );

describe("bazaar styles", () => {
  it("styles only markets that exist", () => {
    const ids = new Set(markets.map((m) => m.id));
    for (const id of STYLED_MARKETS) expect(ids.has(id), id).toBe(true);
  });

  it("sells every styled stall's goods through a real hawker menu", () => {
    for (const style of Object.values(BAZAAR_STYLES))
      for (const [, goods] of style.goods) {
        const menu = menuAt(`vendor:${goods.vendor}`, { outlets: [], atHub: false });
        expect(menu?.items.length, `${style.id}: ${goods.vendor}`).toBeGreaterThan(0);
      }
  });

  it("gives each style's signature stall types to a stall in one of its markets", () => {
    for (const style of Object.values(BAZAAR_STYLES)) {
      const types = new Set(
        STYLED_MARKETS.filter((id) => bazaarStyle(id)?.id === style.id).flatMap((id) =>
          market(id).stalls.map((s) => s.type),
        ),
      );
      for (const sig of style.signature) expect(types.has(sig), `${style.id}: ${sig}`).toBe(true);
    }
  });

  it("leaves unstyled markets with the plain bazaar look", () => {
    expect(bazaarStyle("kamla-nagar")).toBeNull();
    expect(goodsFor("spices").tile).toBe(T.spiceSacks);
    expect(goodsFor("spices", bazaarStyle("khari-baoli")).tile).toBe(T.spiceMounds);
  });
});

describe("styled markets", () => {
  it("Sarojini: export-surplus heaps on brick lanes, Rs 100-300 tees", () => {
    const m = generateMarket(market("sarojini-nagar-market"));
    expect(m.deco).toContain(T.exportHeap);
    expect(m.deco).toContain(T.teeBoard);
    expect(m.ground).toContain(T.marketFloorBrick);
    expect(hawkersOf("sarojini-nagar-market").has("Export Surplus Wala")).toBe(true);
    const tees = menuAt("vendor:Export Surplus Wala", { outlets: [], atHub: false })?.items ?? [];
    for (const item of tees.filter((i) => /tee|top/i.test(i.name))) {
      expect(item.price).toBeGreaterThanOrEqual(100);
      expect(item.price).toBeLessThanOrEqual(300);
    }
  });

  it("Karol Bagh: wedding wear; Gaffar: phone accessories", () => {
    const kb = generateMarket(market("karol-bagh-ajmal-khan-road"));
    expect(kb.deco).toContain(T.lehengaMannequin);
    expect(kb.deco).toContain(T.sherwaniRack);
    expect(hawkersOf("gaffar-market").has("Gaffar Accessories")).toBe(true);
  });

  it("Lajpat Nagar: suits, mehendi artists, dahi bhalle", () => {
    const m = generateMarket(market("lajpat-nagar-central-market"));
    for (const tile of [T.suitBolts, T.mehendiStool, T.dahiBhalleCart]) expect(m.deco).toContain(tile);
    const hawkers = hawkersOf("lajpat-nagar-central-market");
    for (const v of ["Suit Wale", "Mehendi Artist", "Dahi Bhalle Wala"]) expect(hawkers.has(v), v).toBe(true);
  });

  it("Chandni Chowk: spices at Khari Baoli, silver at Dariba, kinari, parathas and jalebi, on old stone", () => {
    expect(generateMarket(market("khari-baoli")).deco).toContain(T.spiceMounds);
    expect(generateMarket(market("dariba-kalan")).deco).toContain(T.silverCounter);
    expect(generateMarket(market("kinari-bazaar")).deco).toContain(T.kinariReels);
    const main = generateMarket(market("chandni-chowk-main"));
    expect(main.deco).toContain(T.parathaTawa);
    expect(main.deco).toContain(T.jalebiKadhai);
    expect(main.ground).toContain(T.marketFloorStone);
    const people = main.npcs.map((n) => n.lineSetId);
    expect(people.some((id) => id === "local.rickshaw-wallah" || id === "local.porter")).toBe(true);
  });

  it("Janpath: jhumkas and bags; Nehru Place: laptops and repairs", () => {
    const jp = generateMarket(market("janpath-market"));
    expect(jp.deco).toContain(T.jhumkaBoard);
    expect(jp.deco).toContain(T.bagStack);
    const np = generateMarket(market("nehru-place-market"));
    expect(np.deco).toContain(T.laptopCounter);
    expect(np.deco).toContain(T.repairBench);
    expect(hawkersOf("nehru-place-market").has("Repair Wala")).toBe(true);
  });

  it("Atta Market and Galleria get a lighter touch", () => {
    expect(generateMarket(market("atta-market-noida")).deco).toContain(T.kurtiRack);
    const g = generateMarket(market("galleria-market-gurugram"));
    expect(g.deco).toContain(T.cafeParasol);
    expect(g.ground).toContain(T.marketFloorTile);
  });

  it("prices every new bazaar item at a real Delhi rate", () => {
    const price = (id: string) => catalog.items.find((i) => i.id === id)?.price;
    expect(price("export-top")).toBe(100);
    expect(price("tempered-glass")).toBe(100);
    expect(price("dahi-bhalle")).toBeLessThanOrEqual(100);
    expect(price("refurb-laptop")).toBeGreaterThan(10000);
  });
});
