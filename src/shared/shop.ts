import data from "../../data/shop/catalog.json";
import { type ShopItem, shopCatalogSchema } from "./schema/shop";
import type { Outlet, OutletKind } from "./schema/world";
import { matchBrandKey } from "./world/brands";
import { type MallShop, type MallShopCategory, openMallShops } from "./world/mall-shops";
import { malls } from "./world/zones";
import { zwiggyItem } from "./zwiggy";

/** Every item and menu, validated. Throws at load if the data is invalid. */
export const catalog = shopCatalogSchema.parse(data);

const byId = new Map(catalog.items.map((item) => [item.id, item]));
const brandKeys = Object.keys(catalog.brands);

export function shopItem(id: string): ShopItem | undefined {
  return byId.get(id);
}

/**
 * The lift a new thing gives when it is bought (new clothes, a new lipstick): its `energy`, for
 * goods only. Food and drink give theirs when eaten.
 */
export function buyLift(item: Pick<ShopItem, "kind" | "energy">): number {
  return item.kind === "goods" ? Math.max(0, item.energy) : 0;
}

/** Things to eat or drink, or a show to watch, all had on the spot; goods only go in the bag. */
export function isEdible(item: Pick<ShopItem, "kind">): boolean {
  return item.kind !== "goods";
}

/**
 * Who sells: `outlet:<Outlet name>`, `street:<id>` (Mother Dairy, chemist, kirana, chai, canteen)
 * or `vendor:<hawker name>`.
 */
export type ShopId = string;

/** A shop's counter: what it is called and what it sells. `kind` is set for Outlets (for opening hours). */
export type Menu = {
  shop: ShopId;
  title: string;
  items: ShopItem[];
  kind?: OutletKind;
  /** A festival sale on: the fraction off goods (already taken off their prices). */
  sale?: number;
};

function items(ids: readonly string[]): ShopItem[] {
  return ids.map((id) => byId.get(id)).filter((item): item is ShopItem => item !== undefined);
}

/** The item ids an Outlet sells: its brand's menu when there is one, else its kind's. */
export function outletMenuIds(outlet: Outlet): readonly string[] {
  const brand = matchBrandKey(outlet.name, brandKeys);
  return (brand ? catalog.brands[brand] : undefined) ?? catalog.kinds[outlet.kind] ?? [];
}

/** What each kind of mall shop sells when its brand has no menu of its own. */
const MALL_MENUS: Record<MallShopCategory, readonly string[]> = {
  department: ["brand-shirt", "brand-dress", "jeans", "perfume", "watch"],
  fashion: ["brand-shirt", "brand-dress", "jeans"],
  ethnic: ["kurta", "brand-dress"],
  footwear: ["sneakers", "chappal"],
  sports: ["sneakers", "brand-shirt", "cricket-ball"],
  electronics: ["earphones", "tws", "power-bank", "phone-cover"],
  eyewear: ["sunglasses"],
  watches: ["watch"],
  beauty: ["lipstick", "perfume"],
  toys: ["soft-toy"],
  gifts: ["greeting-card", "soft-toy"],
  books: ["paperback", "notebook"],
  hypermarket: ["maggi", "parle-g", "lays", "thums-up", "atta"],
  luxury: ["luxury-tote", "perfume"],
  gaming: ["arcade-card"],
  coaching: ["demo-class", "notebook"],
  bar: catalog.kinds.bar ?? [],
  food: catalog.kinds.qsr ?? [],
  cafe: catalog.kinds.cafe ?? [],
  // Tickets are sold by the cinema's own counter (shared/cinema.ts), seat by seat.
  multiplex: [],
  snacks: ["popcorn-salted", "popcorn-caramel", "cinema-pepsi", "nachos-combo"],
};

/** The hours a mall shop keeps: the cinema's, a bar's, or the mall's. */
const MALL_HOURS: Partial<Record<MallShopCategory, OutletKind>> = { multiplex: "cinema", snacks: "cinema", bar: "bar" };

/** The item ids a mall shop sells: its brand's menu for food and cafes, else its category's. */
export function mallMenuIds(shop: Pick<MallShop, "name" | "category">): readonly string[] {
  if (shop.category === "food" || shop.category === "cafe" || shop.category === "footwear") {
    const brand = matchBrandKey(shop.name, brandKeys);
    const menu = brand ? catalog.brands[brand] : undefined;
    if (menu) return menu;
  }
  return MALL_MENUS[shop.category];
}

/** Where the Player is, as far as shops care: the Outlets around them, and whether it is an office hub. */
export type ShopContext = {
  outlets: readonly Outlet[];
  atHub: boolean;
  /** The ids of the malls with a gate on the Player's street. */
  malls?: readonly string[];
  /** A festival sale (`saleOn`): the fraction off goods in Outlets and mall shops. */
  sale?: number;
};

/** Goods marked down for a festival sale; food, drink and shows keep their prices. */
export function onSale(list: ShopItem[], sale: number | undefined): { items: ShopItem[]; sale?: number } {
  if (!sale || sale <= 0 || !list.some((i) => i.kind === "goods")) return { items: list };
  return {
    items: list.map((i) => (i.kind === "goods" ? { ...i, price: Math.max(1, Math.round(i.price * (1 - sale))) } : i)),
    sale,
  };
}

/**
 * The menu of a shop the Player is at, or null when there is no such shop here. The server calls
 * this with the Player's own place, so a client cannot buy from an Outlet across town.
 */
export function menuAt(shop: ShopId, here: ShopContext): Menu | null {
  const at = shop.indexOf(":");
  if (at < 0) return null;
  const kind = shop.slice(0, at);
  const key = shop.slice(at + 1);
  if (kind === "outlet") {
    const outlet = here.outlets.find((o) => o.name === key);
    if (!outlet) return null;
    return { shop, title: outlet.name, ...onSale(items(outletMenuIds(outlet)), here.sale), kind: outlet.kind };
  }
  if (kind === "street") {
    const menu = catalog.street[key];
    if (!menu || (key === "canteen" && !here.atHub)) return null;
    return { shop, title: menu.title, items: items(menu.items) };
  }
  if (kind === "mall") {
    const slash = key.indexOf("/");
    const mallId = key.slice(0, slash);
    const mall = malls.find((m) => m.id === mallId);
    if (slash < 0 || !mall || (here.malls && !here.malls.includes(mallId))) return null;
    const counter = openMallShops(mall).find((s) => s.name === key.slice(slash + 1));
    if (!counter) return null;
    return {
      shop,
      title: counter.name,
      ...onSale(items(mallMenuIds(counter)), here.sale),
      kind: MALL_HOURS[counter.category] ?? "mall",
    };
  }
  if (kind === "vendor") {
    const ids = catalog.vendors[key];
    return ids ? { shop, title: key, items: items(ids) } : null;
  }
  return null;
}

/**
 * A shop's menu for showing at the counter, without checking where the Player is (the server
 * does that on purchase). An Outlet is looked up by name in the Outlet data.
 */
export function menuPreview(
  shop: ShopId,
  allOutlets: Readonly<Record<string, readonly Outlet[]>>,
  sale = 0,
): Menu | null {
  if (!shop.startsWith("outlet:")) return menuAt(shop, { outlets: [], atHub: true, sale });
  const name = shop.slice("outlet:".length);
  for (const list of Object.values(allOutlets)) {
    const outlet = list.find((o) => o.name === name);
    if (outlet) return menuAt(shop, { outlets: [outlet], atHub: true, sale });
  }
  return null;
}

/** The street shops whose keepers are known by their line set. */
const STREET_KEEPERS: Record<string, string> = {
  "residential.kirana-uncle": "street:kirana",
  "residential.chaiwala": "street:chai",
  "venue.mother-dairy": "street:mother-dairy",
  "venue.chemist": "street:chemist",
  "office.canteen": "street:canteen",
};

/** The shop a person in the street keeps, or null if they sell nothing. */
export function shopForNpc(npc: { lineSetId: string; name?: string; wander: boolean; shop?: string }): ShopId | null {
  if (npc.wander) return null;
  if (npc.shop) return npc.shop;
  if (npc.name && catalog.vendors[npc.name]) return `vendor:${npc.name}`;
  return STREET_KEEPERS[npc.lineSetId] ?? null;
}

/** Zwiggy dishes in the bag are `zwiggy:<dish id>`. */
export const ZWIGGY_PREFIX = "zwiggy:";

/** What something in the bag is, whether bought at a counter, from Zeptoh or from Zwiggy. */
export type BagThing = Pick<ShopItem, "name" | "emoji" | "kind" | "bhookh" | "energy" | "minutes">;

/**
 * An item in the bag by id. A Zwiggy dish fills you up by how big it is: about a fifth of its
 * price in Bhookh, at least 25 and at most 70.
 */
export function bagThing(itemId: string): BagThing | undefined {
  if (itemId.startsWith(ZWIGGY_PREFIX)) {
    const dish = zwiggyItem(itemId.slice(ZWIGGY_PREFIX.length));
    if (!dish) return undefined;
    const bhookh = Math.max(25, Math.min(70, Math.round(dish.price / 5)));
    return { name: dish.name, emoji: dish.emoji, kind: "food", bhookh, energy: 6, minutes: 15 };
  }
  return byId.get(itemId);
}

/** Zeptoh: what one order may hold, the fee, and how long the rider takes (World Clock minutes). */
export const ZEPTOH = { maxItems: 8, handlingFee: 9, deliveryFee: 25, freeDeliveryOver: 199, minutes: 10 } as const;

/** What Zeptoh charges for a basket: the items, a handling fee, and delivery unless the basket is big. */
export function zeptohTotal(basket: readonly { itemId: string; qty: number }[]): number | null {
  let total = 0;
  for (const line of basket) {
    const item = byId.get(line.itemId);
    if (!item || !catalog.zeptoh.includes(item.id)) return null;
    total += item.price * line.qty;
  }
  return total + ZEPTOH.handlingFee + (total >= ZEPTOH.freeDeliveryOver ? 0 : ZEPTOH.deliveryFee);
}

/** The most things the bag holds, delivered or on the way. */
export const BAG_LIMIT = 30;
