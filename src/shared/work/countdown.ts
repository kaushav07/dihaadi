import { realToGame } from "../clock";

/** Whole game minutes from one real instant to another (negative when `toMs` is earlier). */
export function gameMinutesBetween(fromMs: number, toMs: number): number {
  const at = (ms: number) => {
    const t = realToGame(ms);
    return Math.floor(Date.UTC(t.year, t.month - 1, t.day) / 60_000) + t.hour * 60 + t.minute;
  };
  return at(toMs) - at(fromMs);
}

/** "2d 4h", "3h 20m" or "45m": the time left in game time, as the World Clock counts it. */
export function formatGameDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${m % 60}m`;
  return `${m}m`;
}
