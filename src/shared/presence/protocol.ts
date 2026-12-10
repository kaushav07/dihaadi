import { z } from "zod";

/** Where a Player can stand, in world pixels. Positions are clamped to this box. */
export const WORLD_MAX = 8192;
/** Players allowed in one location at once (office or metro station). */
export const MAX_PLAYERS_PER_ROOM = 50;
/** Server ignores a socket's moves arriving faster than this (about 5 per second). */
export const MIN_MOVE_INTERVAL_MS = 200;
/** Display names are short; Players are not given a chat channel. */
export const MAX_NAME_LENGTH = 24;

export const locationIdSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use kebab-case");

export const facingSchema = z.enum(["up", "down", "left", "right"]);
export type Facing = z.infer<typeof facingSchema>;

export const identitySchema = z.object({
  playerId: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
});
export type Identity = z.infer<typeof identitySchema>;

export const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  facing: facingSchema,
});
export type Position = z.infer<typeof positionSchema>;

export const presentPlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  ...positionSchema.shape,
});
export type PresentPlayer = z.infer<typeof presentPlayerSchema>;

/** Client to server. */
export const clientMessageSchema = z.object({
  type: z.literal("move"),
  ...positionSchema.shape,
});
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const errorCodeSchema = z.enum(["room_full", "replaced", "bad_message"]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Server to client. */
export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("snapshot"),
    self: z.string(),
    players: z.array(presentPlayerSchema),
  }),
  z.object({ type: z.literal("join"), player: presentPlayerSchema }),
  z.object({ type: z.literal("move"), id: z.string(), ...positionSchema.shape }),
  z.object({ type: z.literal("leave"), id: z.string() }),
  z.object({ type: z.literal("error"), code: errorCodeSchema }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;

/** Parse a raw WebSocket frame; returns null for anything malformed. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  return parseJson(raw, clientMessageSchema);
}

export function parseServerMessage(raw: unknown): ServerMessage | null {
  return parseJson(raw, serverMessageSchema);
}

function parseJson<T>(raw: unknown, schema: z.ZodType<T>): T | null {
  if (typeof raw !== "string") return null;
  try {
    const result = schema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function clampPosition(p: Position): Position {
  const clamp = (n: number) => Math.min(WORLD_MAX, Math.max(0, Math.round(n)));
  return { x: clamp(p.x), y: clamp(p.y), facing: p.facing };
}
