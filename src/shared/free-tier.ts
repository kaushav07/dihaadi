/** Cloudflare's free daily limits reset at 00:00 UTC (see docs/free-tier-budget.md). */

/** The API error code sent (with HTTP 503) while a free daily limit is used up. */
export const WORLD_RESTING = "world_resting";

export type WorldResting = { error: typeof WORLD_RESTING; resetsAt: string };

/** The next 00:00 UTC strictly after `now` (ms since epoch). Exactly at midnight, that is the following day. */
export function nextResetUtc(now: number): Date {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
}

/** Clock time of an instant in India Standard Time, e.g. "05:30". */
export function formatIst(iso: string | number | Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}
