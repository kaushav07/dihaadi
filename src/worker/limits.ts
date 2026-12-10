import type { Context } from "hono";
import { nextResetUtc, WORLD_RESTING, type WorldResting } from "../shared/free-tier";

// Messages Cloudflare uses when a free daily limit is used up, from
// https://developers.cloudflare.com/d1/observability/debug-d1/#error-list and
// https://developers.cloudflare.com/workers/platform/limits/#daily-requests (Error 1027).
const FREE_LIMIT_MESSAGES = [
  /exceeded D1's free tier daily row (read|write) limit/i,
  /free tier daily/i,
  /\bdurable objects? free tier\b/i,
  /exceeded .*daily .*limit/i,
  /\b(error|code)[: ]*1027\b/i,
];

/** True when `error` (or anything it wraps, e.g. Drizzle's `cause`) says a free daily limit was hit. */
export function isFreeLimitError(error: unknown): boolean {
  for (let e = error, depth = 0; e != null && depth < 5; depth++) {
    const message = e instanceof Error ? e.message : typeof e === "string" ? e : "";
    if (FREE_LIMIT_MESSAGES.some((re) => re.test(message))) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

export function worldResting(now: number): WorldResting {
  return { error: WORLD_RESTING, resetsAt: nextResetUtc(now).toISOString() };
}

/** Hono's onError handler: free-limit errors become 503 world_resting; everything else stays a 500. */
export function handleError(now: () => number) {
  return (error: Error, c: Context) => {
    if (isFreeLimitError(error)) return c.json(worldResting(now()), 503);
    console.error(error);
    return c.json({ error: "internal_error" }, 500);
  };
}
