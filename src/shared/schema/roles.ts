import { z } from "zod";
import { idSchema } from "./skills";

export const urgencies = ["low", "medium", "high", "critical"] as const;
export const urgencySchema = z.enum(urgencies);
export type Urgency = z.infer<typeof urgencySchema>;

export const workItemTemplateSchema = z.object({
  id: idSchema,
  title: z.string().min(1),
  description: z.string().min(1),
  urgency: urgencySchema,
  /** Game hours from handing over the Work Item to its deadline. */
  baseDeadlineHours: z.number().positive(),
  /** Game hours of focused work needed at the required Skill level. */
  effort: z.number().positive(),
  /** Skills exercised by this Work Item, by Skill id. */
  skills: z.array(idSchema).min(1),
});

export type WorkItemTemplate = z.infer<typeof workItemTemplateSchema>;

const outcomeLinesSchema = z.array(z.string().min(1)).min(1);

/** A Role's own words for a shared Approach: a call centre does not "write the test". */
export const approachTextSchema = z.object({
  label: z.string().min(1),
  hint: z.string().min(1),
  outcomes: z.object({ great: outcomeLinesSchema, ok: outcomeLinesSchema, sloppy: outcomeLinesSchema }).optional(),
});

export type ApproachText = z.infer<typeof approachTextSchema>;

export const roleSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Skills that matter for this Role; weight 1 (minor) to 5 (core). */
  skills: z.array(z.object({ skillId: idSchema, weight: z.number().int().min(1).max(5) })).min(1),
  workItems: z.array(workItemTemplateSchema).min(1),
  /** Role wording for the shared Approaches, by Approach id; the numbers stay the Approach's. */
  approachText: z.record(idSchema, approachTextSchema).optional(),
});

export type Role = z.infer<typeof roleSchema>;
