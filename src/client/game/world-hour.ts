import { realToGame } from "../../shared/clock";
import { hourOf } from "../../shared/world/hours";

/**
 * The hour on the World Clock (0 to 24, with fractions), as the top bar shows it.
 * In dev, `?hour=2` pins it, for trying the night.
 */
export function worldHour(now = Date.now()): number {
  if (import.meta.env.DEV) {
    const pinned = new URLSearchParams(location.search).get("hour");
    if (pinned !== null && pinned !== "" && Number.isFinite(Number(pinned))) return Number(pinned) % 24;
  }
  return hourOf(realToGame(now));
}
