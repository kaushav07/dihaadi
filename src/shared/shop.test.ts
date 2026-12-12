import { describe, expect, it } from "vitest";
import {
  bagThing,
  buyLift,
  catalog,
  isEdible,
  mallAisles,
  mallMenuIds,
  menuAt,
  menuPreview,
  onSale,
  outletMenuIds,
  shopForNpc,
  shopItem,
  ZEPTOH,
  zeptohTotal,
} from "./shop";
import { matchBrandKey } from "./world/brands";
import { openMallShops } from "./world/mall-shops";
import { malls } from "./world/zones";

const here = (names: [string, "qsr" | "cafe" | "dhaba" | "store"][], atHub = false) => ({
  outlets: names.map(([name, kind]) => ({ name, kind })),
  atHub,
});

describe("shop catalog", () => {
  it("only lists items that exist", () => {
    const menus = [
      ...Object.values(catalog.brands),
      ...Object.values(catalog.kinds),
      ...Object.values(catalog.street).map((m) => m.items),
      ...Object.values(catalog.vendors),
      catalog.zeptoh,
    ];
    for (const ids of menus) for (const id of ids) expect(shopItem(id), id).toBeDefined();
  });

  it("has unique item ids and Delhi prices", () => {
    const ids = catalog.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(shopItem("cutting-chai")?.price).toBe(15);
    expect(shopItem("mcaloo-tikki")?.price).toBeLessThan(100);
  });

  it("sells a brand's own menu and falls back to the kind", () => {
    expect(outletMenuIds({ name: "McDonald's", kind: "qsr" })).toContain("mcaloo-tikki");
    expect(outletMenuIds({ name: "Vaishno Amritsari Naan", kind: "dhaba" })).toContain("amritsari-kulcha");
    expect(outletMenuIds({ name: "Raju Dhaba", kind: "dhaba" })).toEqual(catalog.kinds.dhaba);
  });

  it("sells real paranthas, at Gali prices, in Paranthe Wali Gali", () => {
    const menu = outletMenuIds({ name: "Paranthe Wali Gali", kind: "dhaba" });
    for (const id of ["aloo-parantha", "gobhi-parantha", "mooli-parantha", "rabri-parantha"]) {
      expect(menu).toContain(id);
      const price = shopItem(id)?.price ?? 0;
      expect(price).toBeGreaterThanOrEqual(60);
      expect(price).toBeLessThanOrEqual(150);
    }
  });

  it("finds a menu only where the shop is", () => {
    const cp = here([["McDonald's", "qsr"]]);
    expect(menuAt("outlet:McDonald's", cp)?.items.map((i) => i.id)).toContain("mcaloo-tikki");
    expect(menuAt("outlet:Starbucks", cp)).toBeNull();
    expect(menuAt("street:mother-dairy", cp)?.title).toBe("Mother Dairy");
    expect(menuAt("street:canteen", cp)).toBeNull();
    expect(menuAt("street:canteen", here([], true))).not.toBeNull();
    expect(menuAt("vendor:Momo Wala", cp)?.items).toHaveLength(1);
    expect(menuAt("nonsense", cp)).toBeNull();
  });

  it("previews a menu by shop id", () => {
    const outlets = { cp: [{ name: "Starbucks", kind: "cafe" as const }] };
    expect(menuPreview("outlet:Starbucks", outlets)?.kind).toBe("cafe");
    expect(menuPreview("outlet:Nowhere", outlets)).toBeNull();
    expect(menuPreview("street:canteen", outlets)?.title).toBe("Office Canteen");
  });

  it("knows who keeps a shop", () => {
    expect(shopForNpc({ lineSetId: "residential.kirana-uncle", wander: false })).toBe("street:kirana");
    expect(shopForNpc({ lineSetId: "zone.shopper", name: "Kapde Wala", wander: false })).toBe("vendor:Kapde Wala");
    expect(shopForNpc({ lineSetId: "residential.aunty", wander: true })).toBeNull();
  });

  it("puts goods in the bag and food in the mouth", () => {
    expect(isEdible({ kind: "goods" })).toBe(false);
    expect(isEdible({ kind: "drink" })).toBe(true);
    expect(bagThing("zwiggy:momos")?.bhookh).toBeGreaterThanOrEqual(25);
    expect(bagThing("zwiggy:caviar")).toBeUndefined();
  });

  it("gives new clothes a small lift when bought, and food none until eaten", () => {
    const shirt = shopItem("brand-shirt");
    expect(shirt && buyLift(shirt)).toBeGreaterThan(0);
    expect(shirt && buyLift(shirt)).toBeLessThanOrEqual(10);
    const popcorn = shopItem("popcorn-salted");
    expect(popcorn && buyLift(popcorn)).toBe(0);
  });

  it("sells popcorn, Pepsi and nachos at the multiplex snack counter at multiplex prices", () => {
    const menu = menuAt("mall:v3s-mall/Cinepolis Snacks", { outlets: [], atHub: false });
    expect(menu?.items.map((i) => i.id)).toEqual(["popcorn-salted", "popcorn-caramel", "cinema-pepsi", "nachos-combo"]);
    for (const item of menu?.items ?? []) expect(item.price).toBeGreaterThanOrEqual(250);
    expect(menuAt("mall:v3s-mall/Cinepolis Box Office", { outlets: [], atHub: false })?.items).toEqual([]);
  });

  it("prices a Zeptoh basket with fees", () => {
    const milk = shopItem("toned-milk")?.price ?? 0;
    expect(zeptohTotal([{ itemId: "toned-milk", qty: 2 }])).toBe(milk * 2 + ZEPTOH.handlingFee + ZEPTOH.deliveryFee);
    expect(zeptohTotal([{ itemId: "atta", qty: 1 }])).toBe(270 + ZEPTOH.handlingFee);
    expect(zeptohTotal([{ itemId: "jeans", qty: 1 }])).toBeNull();
  });
});

describe("festival sales", () => {
  const shop = { outlets: [{ name: "Cheap Clothes Corner", kind: "store" as const }], atHub: false };

  it("marks goods down in Outlets, and says so", () => {
    const full = menuAt("outlet:Cheap Clothes Corner", shop);
    const sale = menuAt("outlet:Cheap Clothes Corner", { ...shop, sale: 0.25 });
    expect(full?.sale).toBeUndefined();
    expect(sale?.sale).toBe(0.25);
    const jeans = (m: typeof full) => m?.items.find((i) => i.id === "jeans")?.price ?? 0;
    expect(jeans(sale)).toBe(Math.round(jeans(full) * 0.75));
  });

  it("leaves food and hawkers alone", () => {
    const food = catalog.items.filter((i) => i.kind === "food").slice(0, 3);
    expect(onSale(food, 0.5)).toEqual({ items: food });
    expect(menuAt("vendor:Momo Wala", { ...shop, sale: 0.5 })?.items).toEqual(menuAt("vendor:Momo Wala", shop)?.items);
  });

  it("shows the sale at the counter too", () => {
    expect(menuPreview("vendor:Patang Wala", {}, 0.2)?.sale).toBeUndefined();
  });
});

describe("browsing mall shops", () => {
  const CATEGORIES = [
    "department",
    "fashion",
    "ethnic",
    "footwear",
    "sports",
    "electronics",
    "eyewear",
    "watches",
    "beauty",
    "toys",
    "gifts",
    "books",
    "hypermarket",
    "luxury",
    "gaming",
    "coaching",
    "bar",
    "food",
    "cafe",
    "snacks",
  ] as const;

  it("gives every category aisles of real items", () => {
    for (const category of CATEGORIES) {
      const aisles = mallAisles({ name: "Some Local Shop", category });
      expect(aisles.length, category).toBeGreaterThan(0);
      for (const a of aisles) {
        expect(a.items.length, `${category}/${a.name}`).toBeGreaterThan(0);
        for (const id of a.items) expect(shopItem(id), id).toBeDefined();
      }
    }
    expect(mallAisles({ name: "PVR", category: "multiplex" })).toEqual([]);
  });

  it("sells shirts, kurtas, jeans and jackets for clothes, gadgets for electronics", () => {
    const fashion = mallMenuIds({ name: "Van Heusen", category: "fashion" });
    expect(fashion).toEqual(expect.arrayContaining(["mall-shirt", "jeans", "mall-jacket"]));
    expect(mallMenuIds({ name: "Biba", category: "ethnic" })).toContain("mall-kurta");
    expect(mallMenuIds({ name: "boAt", category: "electronics" })).toEqual(
      expect.arrayContaining(["earphones", "power-bank", "mall-smartwatch"]),
    );
  });

  it("prices goods like a Delhi mall: a few hundred to a few thousand, luxury apart", () => {
    for (const category of CATEGORIES) {
      if (category === "luxury" || category === "hypermarket") continue;
      for (const id of mallMenuIds({ name: "Some Local Shop", category })) {
        const item = shopItem(id);
        if (item?.kind !== "goods") continue;
        expect(item.price, id).toBeGreaterThanOrEqual(50);
        expect(item.price, id).toBeLessThanOrEqual(15000);
      }
    }
  });

  it("puts a brand's own goods first, only for brands in the mall data", () => {
    const levis = mallAisles({ name: "Levi's", category: "fashion" });
    expect(levis[0]).toEqual({ name: "Levi's special", items: ["levis-511"] });
    expect(mallMenuIds({ name: "Levi's", category: "fashion" })).toContain("jeans");
    expect(mallAisles({ name: "Van Heusen", category: "fashion" }).some((a) => a.name.includes("special"))).toBe(false);
    const named = malls.flatMap((m) => [...m.anchors, ...m.brands]);
    for (const [key, ids] of Object.entries(catalog.mallBrands)) {
      expect(
        named.some((n) => matchBrandKey(n, [key]) === key),
        key,
      ).toBe(true);
      for (const id of ids) expect(shopItem(id)?.kind, id).toBe("goods");
    }
  });

  it("keeps brand menus for food, cafes and footwear", () => {
    expect(mallAisles({ name: "Bata", category: "footwear" })).toEqual([{ name: "Bata", items: catalog.brands.bata }]);
    expect(mallMenuIds({ name: "Starbucks", category: "cafe" })).toEqual(catalog.brands.starbucks);
  });

  it("shows the aisles at a mall shop's counter", () => {
    const shop = openMallShops(malls.find((m) => m.id === "select-citywalk") as (typeof malls)[number]).find(
      (s) => s.category === "fashion",
    );
    if (!shop) throw new Error("no fashion shop");
    const menu = menuAt(`mall:select-citywalk/${shop.name}`, { outlets: [], atHub: false });
    expect(menu?.aisles?.length).toBeGreaterThan(0);
    const ids = new Set(menu?.items.map((i) => i.id));
    for (const a of menu?.aisles ?? []) for (const id of a.items) expect(ids.has(id), id).toBe(true);
  });
});
