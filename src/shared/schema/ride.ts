import { z } from "zod";

const lines = z.array(z.string().min(1)).min(1);

/** data/world/auto-drivers.json: what auto drivers say while the Player haggles. Lines may use {place} and {fare}. */
export const autoDriversSchema = z.object({
  names: lines,
  greet: lines,
  ask: lines,
  night: lines,
  /** What the Player says to bargain. */
  haggle: lines,
  agreed: lines,
  meterKharab: lines,
  refused: lines,
  /** The Player is already on a trip. */
  busy: lines,
  /** No place in range. */
  nowhere: lines,
  /** Not enough in the bank. */
  broke: lines,
  /** Getting in. */
  off: lines,
});

export type AutoDrivers = z.infer<typeof autoDriversSchema>;
