import { z } from "zod";
import { levelIds } from "./companies";
import { idSchema } from "./skills";

export const characterKinds = ["hr", "manager", "coworker", "founder"] as const;
export type CharacterKind = (typeof characterKinds)[number];

/**
 * A Scripted Character: a game-controlled person placed at a Company to seed a new world
 * (ADR 0001). Everything about them is a choice from fixed lists, like a real Player's
 * profile, so they never say anything a Player could not.
 */
export const scriptedCharacterSchema = z.object({
  /** Kebab-case and never changed once merged: the Player id and every virtual Post id derive from it. */
  id: idSchema,
  name: z.string().min(1).max(60),
  kind: z.enum(characterKinds),
  /** A Level at their Company; the Company's own title for it is what profiles show. */
  level: z.enum(levelIds),
  /** Their Role, when it is one the game has data for (HR and founders have none). */
  roleId: idSchema.optional(),
  /** A headline template and one option id per slot, as a Player would choose it. */
  headline: z.object({ templateId: idSchema, values: z.record(idSchema, idSchema) }),
  /** How they post: the chance of a Post on any game day, and which Post templates they favour. */
  persona: z.object({
    postsPerDay: z.number().gt(0).max(1),
    templates: z.array(idSchema).min(1),
  }),
});
export type ScriptedCharacter = z.infer<typeof scriptedCharacterSchema>;

/** One file in `data/scripted-characters/`: the people at one Company. */
export const scriptedCompanySchema = z.object({
  companyId: idSchema,
  characters: z.array(scriptedCharacterSchema).min(3),
});
export type ScriptedCompany = z.infer<typeof scriptedCompanySchema>;
