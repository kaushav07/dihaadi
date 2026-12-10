import { z } from "zod";
import { idSchema } from "./skills";

/** One choice a Player can pick for a headline slot. */
export const slotOptionSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(60),
});

/** Slot name to its fixed list of options. */
export const headlineSlotsSchema = z.record(idSchema, z.array(slotOptionSchema).min(1));

/** A headline with `{slot}` placeholders a Player fills from fixed lists (no free text in v0.1). */
export const headlineTemplateSchema = z.object({
  id: idSchema,
  text: z.string().min(1).max(120),
});

/** A Post with `{slot}` placeholders, filled from the same fixed slot lists (no free text in v0.1). */
export const postTemplateSchema = z.object({
  id: idSchema,
  text: z.string().min(1).max(280),
});

/** A way to react to a Post. The id is stored on the reaction, so never rename a merged one. */
export const reactionSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(30),
});

/** A CV line a Player earns. The id is stored on the Player, so never rename a merged one. */
export const achievementSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(160),
});

/**
 * A direct message a Player sends by picking a template and one option per slot. Like headlines,
 * a message is only a template id plus option ids: no free text in v0.1. `kind` hints what the
 * composer offers when starting a chat and when replying; the server accepts either.
 */
export const dmTemplateSchema = z.object({
  id: idSchema,
  kind: z.enum(["opener", "reply"]),
  text: z.string().min(1).max(200),
});

export type DmTemplate = z.infer<typeof dmTemplateSchema>;
export type SlotOption = z.infer<typeof slotOptionSchema>;
export type HeadlineSlots = z.infer<typeof headlineSlotsSchema>;
export type HeadlineTemplate = z.infer<typeof headlineTemplateSchema>;
export type PostTemplate = z.infer<typeof postTemplateSchema>;
export type ReactionDef = z.infer<typeof reactionSchema>;
export type AchievementDef = z.infer<typeof achievementSchema>;
