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
