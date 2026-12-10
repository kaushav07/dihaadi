import { z } from "zod";
import { idSchema } from "./skills";

/** Highest level a Background can start a Skill at (degree level plus the best college tier bonus). */
export const MAX_START_SKILL_LEVEL = 7;

/** A degree or course a Player can start their Life with. */
export const degreeSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Starting Skill levels, keyed by Skill id. */
  skills: z.record(idSchema, z.number().int().min(1).max(5)),
  /** Starting bank balance in whole rupees, before the college tier bonus. */
  bankBalance: z.number().int().min(0),
});

/** How well-regarded the Player's college is. */
export const collegeTierSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  /** The satirical label shown in the form. */
  label: z.string().min(1),
  description: z.string().min(1),
  /** Levels added to every Skill the degree starts with. */
  skillBonus: z.number().int().min(0).max(2),
  /** Rupees added to the starting bank balance. */
  bankBonus: z.number().int().min(0),
});

export type Degree = z.infer<typeof degreeSchema>;
export type CollegeTier = z.infer<typeof collegeTierSchema>;
