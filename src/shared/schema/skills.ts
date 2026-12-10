import { z } from "zod";

export const idSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use kebab-case");

export const skillSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  maxLevel: z.number().int().min(1).max(100),
});

export type Skill = z.infer<typeof skillSchema>;
