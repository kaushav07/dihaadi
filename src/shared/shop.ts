import data from "../../data/shop/catalog.json";
import { cookedThing, GHAR_PREFIX, sabziPrice } from "./cooking";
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
  /** Mall shops: the items grouped to browse by, as ids into `items`. */
  aisles?: Aisle[];
};

function items(ids: readonly string[]): ShopItem[] {
  return ids.map((id) => byId.get(id)).filter((item): item is ShopItem => item !== undefined);
}

/** The item ids an Outlet sells: its brand's menu when there is one, else its kind's. */
export function outletMenuIds(outlet: Outlet): readonly string[] {
  const brand = matchBrandKey(outlet.name, brandKeys);
  return (brand ? catalog.brands[brand] : undefined) ?? catalog.kinds[outlet.kind] ?? [];
}

/** One aisle of a mall shop: what it is called and the items on it, to browse by. */
export type Aisle = { name: string; items: readonly string[] };

const kindAisle = (k: OutletKind, name: string): Aisle[] => [{ name, items: catalog.kinds[k] ?? [] }];

/** What each kind of mall shop sells, aisle by aisle, at Delhi mall prices. */
const MALL_AISLES: Record<MallShopCategory, readonly Aisle[]> = {
  department: [
    { name: "Men", items: ["mall-shirt", "brand-shirt", "mall-polo", "jeans", "mall-chinos", "mall-blazer"] },
    { name: "Women", items: ["mall-top", "brand-dress", "mall-kurta", "mall-handbag"] },
    { name: "Accessories", items: ["mall-wallet", "mall-belt", "watch", "perfume"] },
    { name: "Home", items: ["mall-bedsheet", "mall-towel"] },
  ],
  fashion: [
    { name: "Shirts & tees", items: ["mall-shirt", "brand-shirt", "mall-tshirt", "mall-polo", "mall-top"] },
    { name: "Bottoms", items: ["jeans", "mall-chinos"] },
    { name: "Jackets", items: ["mall-jacket", "mall-hoodie", "mall-blazer"] },
    { name: "Dresses", items: ["brand-dress"] },
  ],
  ethnic: [
    { name: "Kurtas", items: ["mall-kurta", "mall-kurta-set", "mall-nehru-jacket"] },
    { name: "Occasion wear", items: ["mall-saree", "mall-sherwani"] },
  ],
  footwear: [
    { name: "Casual", items: ["sneakers", "mall-sandals", "mall-flip-flops", "chappal"] },
    { name: "Formal", items: ["mall-formal-shoes", "mall-loafers", "mall-heels"] },
  ],
  sports: [
    { name: "Shoes", items: ["mall-running-shoes", "sneakers"] },
    { name: "Clothing", items: ["mall-dryfit", "mall-track-pants"] },
    { name: "Gear", items: ["mall-yoga-mat", "mall-racquet", "mall-football", "cricket-ball", "mall-gym-bag"] },
  ],
  electronics: [
    { name: "Audio", items: ["earphones", "tws", "mall-headphones", "mall-speaker"] },
    { name: "Wearables", items: ["mall-smartwatch"] },
    { name: "Accessories", items: ["power-bank", "mall-charger", "mall-cable", "phone-cover", "mall-pendrive"] },
    { name: "Grooming", items: ["mall-trimmer"] },
  ],
  eyewear: [
    { name: "Glasses", items: ["mall-specs", "mall-blu-glasses", "mall-contacts"] },
    { name: "Sunglasses", items: ["sunglasses"] },
  ],
  watches: [
    { name: "Watches", items: ["mall-analog-watch", "watch", "mall-smartwatch"] },
    { name: "Straps", items: ["mall-watch-strap"] },
  ],
  beauty: [
    { name: "Makeup", items: ["lipstick", "mall-kajal", "mall-foundation", "mall-nail-paint"] },
    { name: "Skin & hair", items: ["mall-face-wash", "mall-sunscreen", "mall-body-lotion", "mall-hair-serum"] },
    { name: "Fragrance", items: ["perfume", "mall-deo"] },
  ],
  toys: [
    { name: "Toys", items: ["soft-toy", "mall-doll", "mall-rc-car", "mall-blocks"] },
    { name: "Games", items: ["mall-board-game", "mall-puzzle"] },
  ],
  gifts: [
    { name: "Gifts", items: ["mall-mug", "mall-photo-frame", "mall-candle", "mall-hamper", "soft-toy"] },
    { name: "Small things", items: ["greeting-card", "mall-keychain"] },
  ],
  books: [
    { name: "Books", items: ["paperback", "mall-hardcover", "mall-self-help", "mall-comic", "mall-exam-guide"] },
    { name: "Stationery", items: ["notebook", "mall-planner", "mall-pens"] },
  ],
  hypermarket: [
    { name: "Snacks", items: ["maggi", "parle-g", "lays", "thums-up"] },
    { name: "Groceries", items: ["atta", "mall-rice", "mall-oil"] },
    { name: "Household", items: ["mall-detergent", "mall-toothpaste", "mall-shampoo"] },
  ],
  luxury: [{ name: "Luxury", items: ["luxury-tote", "mall-lux-wallet", "mall-lux-belt", "mall-lux-scarf", "perfume"] }],
  gaming: [{ name: "Games", items: ["arcade-card", "bowling", "vr-ride"] }],
  coaching: [{ name: "Classes", items: ["demo-class", "notebook"] }],
  bar: kindAisle("bar", "Drinks"),
  food: kindAisle("qsr", "Menu"),
  cafe: kindAisle("cafe", "Menu"),
  // Tickets are sold by the cinema's own counter (shared/cinema.ts), seat by seat.
  multiplex: [],
  snacks: [{ name: "Snacks", items: ["popcorn-salted", "popcorn-caramel", "cinema-pepsi", "nachos-combo"] }],
};

/** The hours a mall shop keeps: the cinema's, a bar's, or the mall's. */
const MALL_HOURS: Partial<Record<MallShopCategory, OutletKind>> = { multiplex: "cinema", snacks: "cinema", bar: "bar" };

const mallBrandKeys = Object.keys(catalog.mallBrands);

/**
 * A mall shop's aisles. Food courts, cafes and shoe shops with a brand menu sell just that; every
 * other shop sells its category's aisles, with its brand's own goods first when the brand has
 * some (only brands from the mall data do).
 */
export function mallAisles(shop: Pick<MallShop, "name" | "category">): Aisle[] {
  if (shop.category === "food" || shop.category === "cafe" || shop.category === "footwear") {
    const brand = matchBrandKey(shop.name, brandKeys);
    const menu = brand ? catalog.brands[brand] : undefined;
    if (menu) return [{ name: shop.name, items: menu }];
  }
  const aisles = [...MALL_AISLES[shop.category]];
  const brand = matchBrandKey(shop.name, mallBrandKeys);
  const own = brand ? catalog.mallBrands[brand] : undefined;
  return own ? [{ name: `${shop.name} special`, items: own }, ...aisles] : aisles;
}

/** The item ids a mall shop sells, every aisle in order, each once. */
export function mallMenuIds(shop: Pick<MallShop, "name" | "category">): readonly string[] {
  return [...new Set(mallAisles(shop).flatMap((a) => a.items))];
}

/** Where the Player is, as far as shops care: the Outlets around them, and whether it is an office hub. */
export type ShopContext = {
  outlets: readonly Outlet[];
  atHub: boolean;
  /** The ids of the malls with a gate on the Player's street. */
  malls?: readonly string[];
  /** A festival sale (`saleOn`): the fraction off goods in Outlets and mall shops. */
  sale?: number;
  /** The game month (1-12): the sabziwala's prices follow the season. */
  month?: number;
};

/** Seasonal sabzi at this month's mandi rate; everything else at its catalog price. */
function inSeason(list: ShopItem[], month: number | undefined): ShopItem[] {
  if (month === undefined) return list;
  return list.map((i) => {
    const price = sabziPrice(i.id, month);
    return price === null ? i : { ...i, price };
  });
}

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
      aisles: mallAisles(counter),
    };
  }
  if (kind === "vendor") {
    const ids = catalog.vendors[key];
    return ids ? { shop, title: key, items: inSeason(items(ids), here.month) } : null;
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
  month?: number,
): Menu | null {
  if (!shop.startsWith("outlet:")) return menuAt(shop, { outlets: [], atHub: true, sale, month });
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
  "residential.sabziwala": "vendor:Sabzi Wala",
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
 * price in Bhookh, at least 25 and at most 70. A home-cooked plate (`ghar:`) by how it turned out.
 */
export function bagThing(itemId: string): BagThing | undefined {
  if (itemId.startsWith(GHAR_PREFIX)) return cookedThing(itemId);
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
