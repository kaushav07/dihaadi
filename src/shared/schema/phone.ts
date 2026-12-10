import { z } from "zod";
import { idSchema } from "./skills";

/** One dish on Zwiggy, the food app on the Player's phone. Prices are whole rupees. */
export const zwiggyItemSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  /** A made-up or parody kitchen; text only, never a logo. */
  outlet: z.string().min(1),
  price: z.number().int().positive(),
  emoji: z.string().min(1),
  /** World Clock minutes from ordering to the door. */
  minutes: z.number().int().positive(),
  tag: z.string().min(1),
});

/** data/phone/zwiggy.json: the menu, and what the app says while the rider is "2 km away". */
export const zwiggyMenuSchema = z.object({
  riderLines: z.array(z.string().min(1)).min(3),
  deliveredLines: z.array(z.string().min(1)).min(1),
  items: z.array(zwiggyItemSchema).min(1),
});

/**
 * When a WhatsUpp message shows, judged from the Life right now. A message with several shows
 * only when all of them hold.
 */
export const chatConditionSchema = z.enum([
  /** Under ₹2,000 in the bank. */
  "broke",
  "jobless",
  "employed",
  /** At least one payslip with money in it. */
  "paid",
  "atHome",
  "away",
  /** 22:00 to 06:00 on the World Clock. */
  "night",
  "day",
  /** The last week of the game month: salary and rent are near. */
  "payWeek",
  /** The first three days of the game month, just after pay day. */
  "monthStart",
]);

export const chatMessageSchema = z.object({
  from: z.enum(["them", "me"]),
  /** May use {name}, {company}, {place}, {rent}, {inhand}, {balance}. */
  text: z.string().min(1),
  when: z.array(chatConditionSchema).optional(),
});

export const chatSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  avatar: z.string().min(1),
  colour: z.string().regex(/^#[0-9a-f]{6}$/i),
  status: z.string().min(1),
  /** The whole chat shows only when these hold. */
  when: z.array(chatConditionSchema).optional(),
  messages: z.array(chatMessageSchema).min(2),
});

/** data/phone/whatsupp.json: scripted chats that change with the Player's Life. */
export const whatsuppSchema = z.object({ chats: z.array(chatSchema).min(1) });

/** One post on Instaglam, by a Scripted Character (`characterId`) or a street character (`npc`). */
export const instaPostSchema = z
  .object({
    id: idSchema,
    characterId: z.string().min(1).optional(),
    npc: z.string().min(1).optional(),
    /** An emoji drawn big on the gradient: the "photo". */
    art: z.string().min(1),
    colours: z.tuple([z.string().regex(/^#[0-9a-f]{6}$/i), z.string().regex(/^#[0-9a-f]{6}$/i)]),
    caption: z.string().min(1),
    likes: z.number().int().nonnegative(),
    place: z.string().min(1),
  })
  .refine((p) => (p.characterId === undefined) !== (p.npc === undefined), "exactly one of characterId or npc");

export const instaglamSchema = z.object({ posts: z.array(instaPostSchema).min(1) });

export type ChatCondition = z.infer<typeof chatConditionSchema>;
export type Chat = z.infer<typeof chatSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type InstaPost = z.infer<typeof instaPostSchema>;
export type ZwiggyItem = z.infer<typeof zwiggyItemSchema>;
export type ZwiggyMenu = z.infer<typeof zwiggyMenuSchema>;
