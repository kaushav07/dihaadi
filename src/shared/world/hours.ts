import data from "../../../data/world/opening-hours.json";
import { type OpeningHours, type OutletKind, openingHoursDataSchema } from "../schema/world";

/** Opening hours by Outlet kind, validated. Throws at load if the data is invalid. */
export const openingHours = openingHoursDataSchema.parse(data);

/** `hour` as a fraction of the day on the World Clock, e.g. 21.5 for 21:30. */
export function hourOf(t: { hour: number; minute: number }): number {
  return t.hour + t.minute / 60;
}

function within(h: OpeningHours, hour: number): boolean {
  return (hour >= h.open && hour < h.close) || hour + 24 < h.close;
}

/** Whether an Outlet of this kind is open at `hour` (0 to 24, fractions allowed). */
export function isOpen(kind: OutletKind, hour: number): boolean {
  return within(openingHours.kinds[kind], hour);
}

/** The quiet hours of the night, when the streets empty out. */
export function isLateNight(hour: number): boolean {
  const { from, to } = openingHours.lateNight;
  return hour >= from || hour < to;
}

/** "10", "21:30" style hour for a sign; past the day's end, "midnight" or "1 am". */
export function formatHour(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60);
  const text = m === 0 ? String(h) : `${h}:${String(m).padStart(2, "0")}`;
  if (hour < 24) return text;
  return hour === 24 ? "midnight" : `${text} am`;
}

/** What a shut door says. `pick` chooses the line (0 to 1); the same pick gives the same line. */
export function closedLine(kind: OutletKind, hour: number, pick = 0): string {
  const lines = openingHours.closedLines;
  const line = lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))] as string;
  const h = openingHours.kinds[kind];
  // In the evening the shop opens tomorrow; in the small hours it opens later today.
  const when = hour >= 12 ? "Kal" : "Aaj";
  return line.replace("{when}", when).replace("{open}", formatHour(h.open)).replace("{close}", formatHour(h.close));
}
