import { z } from "zod";
import { idSchema } from "./skills";
import { outletKindSchema } from "./world";

/**
 * What an item is: something to eat, something to drink, goods that go in the bag, or a show
 * (a movie, a game zone card) enjoyed on the spot and never carried away.
 */
export const shopItemKindSchema = z.enum(["food", "drink", "goods", "show"]);

/**
 * One thing a shop sells. Prices are whole rupees at Delhi rates (research:
 * .claude/notes/world-research/food-prices.md). `bhookh` and `energy` are what eating it
 * restores (energy can dip: beer); for goods, `energy` is the lift of buying something new
 * (clothes, shoes, a lipstick). `minutes` is how long eating it takes on the World Clock.
 */
export const shopItemSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  emoji: z.string().min(1),
  price: z.number().int().positive(),
  kind: shopItemKindSchema,
  bhookh: z.number().int().min(0).max(100),
  energy: z.number().int().min(-50).max(100),
  minutes: z.number().int().min(0).max(120),
});

const menuSchema = z.object({ title: z.string().min(1), items: z.array(idSchema).min(1) });

/** data/shop/catalog.json: every item, and which shops sell which. */
export const shopCatalogSchema = z.object({
  items: z.array(shopItemSchema).min(1),
  /** Menus of real brands, keyed like the emblem keys ("mcdonalds"), matched against Outlet names. */
  brands: z.record(z.string().regex(/^[a-z0-9]+$/), z.array(idSchema).min(1)),
  /** The menu of any Outlet of this kind whose brand has no menu of its own. */
  kinds: z.record(outletKindSchema, z.array(idSchema).min(1)),
  /** Shops that are not Outlets: the Mother Dairy booth, the chemist, the kirana, the chai tapri, the canteen. */
  street: z.record(idSchema, menuSchema),
  /** Market hawkers by what they are called ("Momo Wala"). */
  vendors: z.record(z.string().min(1), z.array(idSchema).min(1)),
  /**
   * Brand-tagged goods a mall shop of that brand sells besides its category's aisles, keyed like
   * `brands`. Only brands found in data/world/malls.json.
   */
  mallBrands: z.record(z.string().regex(/^[a-z0-9]+$/), z.array(idSchema).min(1)),
  /** What Zeptoh delivers. */
  zeptoh: z.array(idSchema).min(1),
});

export type ShopItem = z.infer<typeof shopItemSchema>;
export type ShopCatalog = z.infer<typeof shopCatalogSchema>;
