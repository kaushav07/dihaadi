import { type Preview, parsePreview, type WorldDay, worldDay } from "../../shared/seasons/today";
import { worldHour } from "./world-hour";

let cached: { search: string; preview: Preview } | null = null;

/**
 * The dev preview in the address bar (`?date=2026-11-01T19:00`, `?season=monsoon`,
 * `?festival=diwali`, `?weather=fog`, `?event=baraat`); empty outside dev.
 */
export function preview(): Preview {
  if (!import.meta.env.DEV || typeof location === "undefined") return {};
  if (cached?.search !== location.search) cached = { search: location.search, preview: parsePreview(location.search) };
  return cached.preview;
}

/** The season, weather, festivals and street event now, at a street (`kind:id`) or nowhere in particular. */
export function dayHere(placeKey: string | null, now = Date.now()): WorldDay {
  return worldDay(placeKey, now, preview(), worldHour(now));
}

/** Today's festival sale (0 for none), as the shop counter shows it. */
export function saleNow(now = Date.now()): number {
  return dayHere(null, now).festivals.reduce((best, f) => Math.max(best, f.festival.sale), 0);
}
