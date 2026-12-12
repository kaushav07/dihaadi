import { z } from "zod";
import { FRIEND_IDS } from "../social/friend-ids";
import { idSchema } from "./skills";

/** Who says a line of an outing: the friend, the Player, or the place itself (narration). */
export const outingSpeakerSchema = z.enum(["friend", "you", "place"]);

/** One thing on an outing's bill, at a real 2025-26 Delhi price in whole rupees. */
export const billItemSchema = z.object({
  label: z.string().min(1),
  price: z.number().int().positive(),
});

/** One weekend outing a friend invites the Player to (data/social/weekend-plans.json). */
export const planTemplateSchema = z.object({
  id: idSchema,
  friend: z.enum(FRIEND_IDS),
  /** The question as the friend sends it. */
  ask: z.string().min(1),
  /** Where to be: any of these place keys. */
  places: z.array(z.string().regex(/^(station|hub|area):[a-z0-9-]+$/)).min(1),
  /** Where, said simply. */
  placeName: z.string().min(1),
  /** 6 = Saturday, 0 = Sunday. */
  weekday: z.union([z.literal(0), z.literal(6)]),
  /** The window on the day, `to` exclusive; `to` may be 24 (midnight). */
  hours: z
    .object({ from: z.number().int().min(0).max(23), to: z.number().int().min(1).max(24) })
    .refine((h) => h.from < h.to, "a plan's window stays inside its day"),
  /** Energy the outing gives. */
  energy: z.number().int().min(0).max(40),
  /** How much the outing lifts the mood (0-100 scale). */
  mood: z.number().int().min(1).max(20),
  /** Friendship points for turning up. */
  points: z.number().int().min(1).max(15),
  /** What the friend says when you show up. */
  arrive: z.string().min(1),
  /** The short scene played when the outing happens, in order. */
  scene: z
    .array(z.object({ who: outingSpeakerSchema, text: z.string().min(1) }))
    .min(2)
    .max(6),
  /** What it cost, split between the two of them. The friend pays; the Player sends their share by UPI. */
  bill: z.object({
    at: z.string().min(1),
    /** An emblem id from data/world/emblems.json for the place, if it has one. */
    emblem: idSchema.optional(),
    items: z.array(billItemSchema).min(1),
  }),
});

export const weekendPlansSchema = z.object({ plans: z.array(planTemplateSchema).min(2) });
