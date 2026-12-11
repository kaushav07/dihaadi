import { z } from "zod";
import tables from "../../data/metro/fare-tables.json";

/**
 * Lines that do not use DMRC's distance bands: Namo Bharat (NCRTC's own fare chart, with a
 * premium coach) and the Airport Express (its own, dearer fares). Each also runs faster
 * between its widely spaced stops. Pure data and lookups, so the Worker and the client agree.
 */
const FareTable = z.object({
  min: z.number().int().positive(),
  /** Premium coach fare as a multiple of the standard fare. */
  premiumMultiplier: z.number().min(1).optional(),
  /** The least a premium coach ticket costs. */
  premiumMin: z.number().int().positive().optional(),
  minutesPerHop: z.number().int().positive(),
  /** Standard fare from the line's first station to each station. */
  fromOrigin: z.record(z.string(), z.number().int().min(0)),
  source: z.string(),
});
export type FareTable = z.infer<typeof FareTable>;

const { $comment: _comment, ...lines } = tables;
export const LINE_FARES: Record<string, FareTable> = z.record(z.string(), FareTable).parse(lines);

/** World Clock minutes from one stop to the next on most lines. */
export const DEFAULT_MINUTES_PER_HOP = 2;

/** World Clock minutes a stop on `lineId`. */
export function hopMinutes(lineId: string): number {
  return LINE_FARES[lineId]?.minutesPerHop ?? DEFAULT_MINUTES_PER_HOP;
}

/** Whole rupees for riding `lineId` from one station to another, or null if the line uses DMRC bands. */
export function tableFare(lineId: string, from: string, to: string): number | null {
  const table = LINE_FARES[lineId];
  if (!table) return null;
  const a = table.fromOrigin[from];
  const b = table.fromOrigin[to];
  if (a === undefined || b === undefined) return null;
  return Math.max(table.min, Math.abs(a - b));
}

/**
 * The premium coach's fare, rounded to ₹10 as NCRTC's chart is (₹110 standard is ₹130 premium),
 * never under the line's premium minimum; null if the line has no premium coach.
 */
export function premiumFare(lineId: string, from: string, to: string): number | null {
  const table = LINE_FARES[lineId];
  const standard = tableFare(lineId, from, to);
  if (table?.premiumMultiplier === undefined || standard === null) return null;
  return Math.max(table.premiumMin ?? 0, Math.round((standard * table.premiumMultiplier) / 10) * 10);
}

/** Lines with a premium coach. */
export function hasPremium(lineId: string): boolean {
  return LINE_FARES[lineId]?.premiumMultiplier !== undefined;
}
