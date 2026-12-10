import { z } from "zod";
import { idSchema } from "./skills";

/** One choice a Player can pick for a headline slot. */
export const slotOptionSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(40),
});

/** Slot name to its fixed list of options. */
export const headlineSlotsSchema = z.record(idSchema, z.array(slotOptionSchema).min(1));

/** A headline with `{slot}` placeholders a Player fills from fixed lists (no free text in v0.1). */
export const headlineTemplateSchema = z.object({
  id: idSchema,
  text: z.string().min(1).max(120),
});

/** A CV line a Player earns. The id is stored on the Player, so never rename a merged one. */
export const achievementSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(160),
});

export type SlotOption = z.infer<typeof slotOptionSchema>;
export type HeadlineSlots = z.infer<typeof headlineSlotsSchema>;
export type HeadlineTemplate = z.infer<typeof headlineTemplateSchema>;
export type AchievementDef = z.infer<typeof achievementSchema>;
