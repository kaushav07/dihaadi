import { nextResetUtc, WORLD_RESTING, type WorldResting } from "../shared/free-tier";

type Listener = (resting: WorldResting | null) => void;

let current: WorldResting | null = null;
const listeners = new Set<Listener>();

/** What the full-screen "world is resting" overlay shows; null while the API is available. */
export function getResting(): WorldResting | null {
  return current;
}

export function setResting(resting: WorldResting | null) {
  current = resting;
  for (const listener of listeners) listener(resting);
}

export function onResting(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Whether this response means a Cloudflare free daily limit is used up: our own 503 `world_resting`,
 * or Cloudflare's 429 "Error 1027" page that replaces our Worker entirely when its request limit is hit.
 */
export async function detectWorldResting(res: Response, now: number = Date.now()): Promise<WorldResting | null> {
  if (res.status !== 503 && res.status !== 429) return null;
  const text = await res.clone().text();
  if (res.status === 503) {
    try {
      const body = JSON.parse(text) as Partial<WorldResting>;
      if (body.error === WORLD_RESTING && typeof body.resetsAt === "string") {
        return { error: WORLD_RESTING, resetsAt: body.resetsAt };
      }
    } catch {
      // Not our JSON, so not ours to handle.
    }
    return null;
  }
  if (/\b1027\b/.test(text)) return { error: WORLD_RESTING, resetsAt: nextResetUtc(now).toISOString() };
  return null;
}

/** `fetch` for API calls: shows the "world is resting" overlay when a free limit is hit. Always returns the response. */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  const resting = await detectWorldResting(res);
  if (resting) setResting(resting);
  return res;
}
