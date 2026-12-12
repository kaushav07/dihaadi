import { realToGame } from "../../shared/clock";
import { previewDate } from "../../shared/seasons/today";
import { hourOf } from "../../shared/world/hours";

/**
 * The hour on the World Clock (0 to 24, with fractions), as the top bar shows it.
 * In dev, `?hour=2` pins it, for trying the night, and `?date=2026-11-01T19:00` jumps to that game time.
 */
export function worldHour(now = Date.now()): number {
  if (import.meta.env.DEV) {
    const q = new URLSearchParams(location.search);
    const pinned = q.get("hour");
    if (pinned !== null && pinned !== "" && Number.isFinite(Number(pinned))) return Number(pinned) % 24;
    const date = q.get("date");
    const at = date ? previewDate(date) : null;
    if (at !== null) return hourOf(realToGame(at));
  }
  return hourOf(realToGame(now));
}

/** The real time the World Clock shows: in dev, `?date=…` pins it, as it does the hour and the season. */
export function clockNow(now = Date.now()): number {
  if (import.meta.env.DEV && typeof location !== "undefined") {
    const date = new URLSearchParams(location.search).get("date");
    const at = date ? previewDate(date) : null;
    if (at !== null) return at;
  }
  return now;
}
