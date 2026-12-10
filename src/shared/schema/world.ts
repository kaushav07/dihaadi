import { z } from "zod";
import { idSchema } from "./skills";

/** One kind of street character and the things they say, one line per chat. */
export const npcCharacterSchema = z.object({
  name: z.string().min(1),
  lines: z.array(z.string().min(1)).min(3),
});

/** data/world/npc-lines.json: characters grouped by neighbourhood theme. */
export const npcLinesSchema = z.object({
  /** What happens when the Player knocks on a house that is not theirs. */
  lockedDoor: z.array(z.string().min(1)).min(1),
  residential: z.record(idSchema, npcCharacterSchema),
  office: z.record(idSchema, npcCharacterSchema),
  station: z.record(idSchema, npcCharacterSchema),
  /** People inside Outlets and offices, and shoppers in the market strip. */
  venue: z.record(idSchema, npcCharacterSchema),
  /** People and animals in markets and at landmarks. */
  zone: z.record(idSchema, npcCharacterSchema),
});

export type NpcCharacter = z.infer<typeof npcCharacterSchema>;
export type NpcLines = z.infer<typeof npcLinesSchema>;

/** What sort of place an Outlet is; picks its shopfront, its interior and its staff. */
export const outletKindSchema = z.enum([
  "cafe",
  "qsr",
  "restaurant",
  "bar",
  "hotel",
  "bookstore",
  "mall",
  "cinema",
  "sweets",
  "bakery",
  "store",
  "dhaba",
]);

/** A real-world brand or landmark the Player can walk into. The name is text only, never a logo. */
export const outletSchema = z.object({
  name: z.string().min(1),
  kind: outletKindSchema,
});

/** data/world/outlets.json: the Outlets around each place, by place id. */
export const outletsSchema = z.record(idSchema, z.array(outletSchema));

export type OutletKind = z.infer<typeof outletKindSchema>;
export type Outlet = z.infer<typeof outletSchema>;

/** Opening and closing hour on the World Clock; `close` past 24 runs into the next day (25 is 1 am). */
export const openingHoursSchema = z
  .object({ open: z.number().min(0).max(24), close: z.number().min(0).max(30) })
  .refine((h) => h.close > h.open, "close must come after open");

/** data/world/opening-hours.json: when each kind of Outlet is open, and what a shut door says. */
export const openingHoursDataSchema = z.object({
  kinds: z.record(outletKindSchema, openingHoursSchema),
  /** The quiet hours: fewer people in the streets. `from` is in the evening, `to` the next morning. */
  lateNight: z.object({ from: z.number().min(12).max(24), to: z.number().min(0).max(12) }),
  /** Lines for a shut door; `{when}`, `{open}` and `{close}` are filled in. */
  closedLines: z.array(z.string().min(1)).min(1),
});

export type OpeningHours = z.infer<typeof openingHoursSchema>;

/** What sort of place a landmark is; picks the layout its zone is generated with. */
export const landmarkCategorySchema = z.enum([
  "monument",
  "temple",
  "park",
  "fort",
  "lake",
  "garden",
  "forest",
  "other",
  "wildlife",
  "ghat",
  "tomb",
  "mosque",
  "dargah",
  "gurudwara",
  "ridge",
  "museum",
  "zoo",
  "bridge",
  "church",
]);

/** A real Delhi NCR landmark the Player can walk round: a fort, a lake, a forest, a shrine... */
export const landmarkSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  category: landmarkCategorySchema,
  /** What the ground looks like, in words. */
  terrain: z.string().min(1),
  /** Things to see there; they turn up as signs and in people's lines. */
  features: z.array(z.string().min(1)).min(1),
  /** Metro stations nearby, nearest first; the first one's street has the gate in. */
  nearestStationIds: z.array(idSchema).min(1),
  city: z.string().min(1),
  /** Position on the 0-1000 map grid. */
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  /** Wild places (forests, ridges, sanctuaries) are bigger, with winding trails and animals. */
  wild: z.boolean(),
});

/** One kind of stall in a market, how it is advertised and how many of them there are. */
export const marketStallSchema = z.object({
  type: idSchema,
  label: z.string().min(1),
  count: z.number().int().min(1),
});

/** A real street market: rows of stalls, its famous shops, and what the hawkers shout. */
export const marketSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  /** The Area, hub or station whose street the market fills; null when it is only a zone. */
  placeId: idSchema.nullable(),
  nearestStationIds: z.array(idSchema).min(1),
  city: z.string().min(1),
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  vibe: z.string().min(1),
  stalls: z.array(marketStallSchema).min(1),
  famousSpots: z.array(z.string().min(1)),
  hawkerLines: z.array(z.string().min(1)).min(3),
});

/** data/world/landmarks.json and data/world/markets.json. */
export const landmarksSchema = z.array(landmarkSchema);
export const marketsSchema = z.array(marketSchema);

export type LandmarkCategory = z.infer<typeof landmarkCategorySchema>;
export type Landmark = z.infer<typeof landmarkSchema>;
export type MarketStall = z.infer<typeof marketStallSchema>;
export type Market = z.infer<typeof marketSchema>;
