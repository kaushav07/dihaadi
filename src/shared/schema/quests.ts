import { z } from "zod";
import { FESTIVAL_IDS } from "../seasons/festivals";
import { NPC_SPRITES } from "../world/tiles";
import { idSchema } from "./skills";

/** Where a quest giver stands: `station:<id>`, `hub:<id>` or `area:<id>`. */
export const questPlaceKeySchema = z.string().regex(/^(station|hub|area):[a-z0-9]+(-[a-z0-9]+)*$/, "use kind:id");

export const MINIGAME_IDS = ["traffic-jam", "chai-rush", "wifi-fix", "kite-patang"] as const;
export const minigameIdSchema = z.enum(MINIGAME_IDS);
export type MinigameId = z.infer<typeof minigameIdSchema>;

export const ACTS = ["pet", "feed", "shoo"] as const;
export const ANIMALS = ["dog", "cow", "cat", "pigeon", "monkey"] as const;
export const actSchema = z.enum(ACTS);
export const animalSchema = z.enum(ANIMALS);
export type Act = z.infer<typeof actSchema>;
export type Animal = z.infer<typeof animalSchema>;

const spriteNames = Object.keys(NPC_SPRITES) as [keyof typeof NPC_SPRITES, ...(keyof typeof NPC_SPRITES)[]];

const line = z.string().min(1).max(220);

export const objectiveSchema = z.discriminatedUnion("kind", [
  /** Play a mini-game; the score is 0 to 100 and must reach `pass`. */
  z.object({ kind: z.literal("minigame"), game: minigameIdSchema, pass: z.number().int().min(1).max(100) }),
  /** Reach a place (and optionally a Zone in it). */
  z.object({
    kind: z.literal("visit"),
    place: questPlaceKeySchema,
    zone: idSchema.optional(),
    /** What the Player is told to do next, e.g. "India Gate tak le jao". */
    todo: line,
  }),
  /** Do an action to animals in the world, `count` times. */
  z.object({
    kind: z.literal("act"),
    act: actSchema,
    animal: animalSchema,
    count: z.number().int().min(1).max(10),
    todo: line,
  }),
  /** A conversation with options; the right ones succeed. */
  z.object({
    kind: z.literal("choice"),
    prompt: line,
    options: z
      .array(z.object({ text: line, correct: z.boolean(), reply: line }))
      .min(2)
      .max(4),
  }),
]);

export const questSchema = z
  .object({
    id: idSchema,
    title: z.string().min(1).max(60),
    giver: z.object({ name: z.string().min(1).max(40), sprite: z.enum(spriteNames) }),
    /** Where the giver stands. */
    place: questPlaceKeySchema,
    /** A Zone inside that place the giver stands in, or absent for the street itself. */
    zone: idSchema.optional(),
    /** A festival quest: the giver is only around while this festival is on. */
    festival: z.enum(FESTIVAL_IDS).optional(),
    /** A water quest: the giver is only around while water is short (`isWaterShort`, April to July). */
    waterShort: z.literal(true).optional(),
    /** World Clock hours the giver is around: `from` up to `to`. `from > to` wraps past midnight. */
    hours: z.object({ from: z.number().min(0).max(24), to: z.number().min(0).max(24) }),
    /** What the Kaam Chalu app says before the Player has found the giver. */
    hint: line,
    /** What the giver says when the Player talks to them. */
    offer: z.array(line).min(1).max(4),
    objective: objectiveSchema,
    reward: z.object({
      money: z.number().int().min(50).max(400),
      /** Flavour line the giver says when it is done. */
      line: line.optional(),
    }),
  })
  .refine((q) => q.hours.from !== q.hours.to, { message: "empty hours window" });

export const questsFileSchema = z.array(questSchema).min(1);

export type Objective = z.infer<typeof objectiveSchema>;
export type Quest = z.infer<typeof questSchema>;
