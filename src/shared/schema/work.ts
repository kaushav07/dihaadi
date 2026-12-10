import { z } from "zod";
import { urgencySchema } from "./roles";
import { idSchema } from "./skills";

const outcomeLinesSchema = z.array(z.string().min(1)).min(1);

/** One way to tackle a Work Item. The best one depends on the Player's Skills and the Urgency. */
export const approachSchema = z.object({
  id: idSchema,
  label: z.string().min(1),
  hint: z.string().min(1),
  /** "item": the Skills the Work Item uses. Otherwise a fixed list of Skill ids. */
  skills: z.union([z.literal("item"), z.array(idSchema).min(1)]),
  /** Skill level that counts as fully competent; by default half the Work Item's effort, from 1 to 8. */
  requiredLevel: z.number().positive().optional(),
  /** Quality (0-100) with no competence at all. */
  base: z.number(),
  /** Quality added at full competence. */
  skillWeight: z.number(),
  /** Quality swings by up to this much either way (seeded). */
  variance: z.number().min(0),
  urgencyBonus: z.record(urgencySchema, z.number()),
  /** Satirical lines for each result tier. */
  outcomes: z.object({ great: outcomeLinesSchema, ok: outcomeLinesSchema, sloppy: outcomeLinesSchema }),
});

export type Approach = z.infer<typeof approachSchema>;
