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

export type ZwiggyItem = z.infer<typeof zwiggyItemSchema>;
export type ZwiggyMenu = z.infer<typeof zwiggyMenuSchema>;
