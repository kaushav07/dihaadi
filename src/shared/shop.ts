import data from "../../data/shop/catalog.json";
import { type ShopItem, shopCatalogSchema } from "./schema/shop";
import type { Outlet, OutletKind } from "./schema/world";
import { matchBrandKey } from "./world/brands";
import { zwiggyItem } from "./zwiggy";

/** Every item and menu, validated. Throws at load if the data is invalid. */
export const catalog = shopCatalogSchema.parse(data);

const byId = new Map(catalog.items.map((item) => [item.id, item]));
const brandKeys = Object.keys(catalog.brands);

export function shopItem(id: string): ShopItem | undefined {
  return byId.get(id);
}

/** Things to eat or drink; goods only go in the bag. */
export function isEdible(item: Pick<ShopItem, "kind">): boolean {
  return item.kind !== "goods";
}

/**
 * Who sells: `outlet:<Outlet name>`, `street:<id>` (Mother Dairy, chemist, kirana, chai, canteen)
 * or `vendor:<hawker name>`.
 */
export type ShopId = string;

/** A shop's counter: what it is called and what it sells. `kind` is set for Outlets (for opening hours). */
export type Menu = { shop: ShopId; title: string; items: ShopItem[]; kind?: OutletKind };

function items(ids: readonly string[]): ShopItem[] {
  return ids.map((id) => byId.get(id)).filter((item): item is ShopItem => item !== undefined);
}

/** The item ids an Outlet sells: its brand's menu when there is one, else its kind's. */
export function outletMenuIds(outlet: Outlet): readonly string[] {
  const brand = matchBrandKey(outlet.name, brandKeys);
  return (brand ? catalog.brands[brand] : undefined) ?? catalog.kinds[outlet.kind] ?? [];
}

/** Where the Player is, as far as shops care: the Outlets around them, and whether it is an office hub. */
export type ShopContext = { outlets: readonly Outlet[]; atHub: boolean };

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
    return { shop, title: outlet.name, items: items(outletMenuIds(outlet)), kind: outlet.kind };
  }
  if (kind === "street") {
    const menu = catalog.street[key];
    if (!menu || (key === "canteen" && !here.atHub)) return null;
    return { shop, title: menu.title, items: items(menu.items) };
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
export function menuPreview(shop: ShopId, allOutlets: Readonly<Record<string, readonly Outlet[]>>): Menu | null {
  if (!shop.startsWith("outlet:")) return menuAt(shop, { outlets: [], atHub: true });
  const name = shop.slice("outlet:".length);
  for (const list of Object.values(allOutlets)) {
    const outlet = list.find((o) => o.name === name);
    if (outlet) return menuAt(shop, { outlets: [outlet], atHub: true });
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
export function shopForNpc(npc: { lineSetId: string; name?: string; wander: boolean }): ShopId | null {
  if (npc.wander) return null;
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
