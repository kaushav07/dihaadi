import type { Point } from "./geometry";

/** Something tappable on the map. `bonus` (map units) lets hubs and Home win over a station at the same spot. */
export type Pickable<T> = { item: T; x: number; y: number; bonus?: number };

/** The pickable nearest a map point, if one is within `radius` map units. */
export function pickNearest<T>(candidates: readonly Pickable<T>[], at: Point, radius: number): T | null {
  let best: { item: T; d: number } | null = null;
  for (const c of candidates) {
    const raw = Math.hypot(c.x - at.x, c.y - at.y);
    if (raw > radius) continue;
    const d = raw - (c.bonus ?? 0);
    if (!best || d < best.d) best = { item: c.item, d };
  }
  return best?.item ?? null;
}
