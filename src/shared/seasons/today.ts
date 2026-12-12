import { daysInMonth, gameToReal, realToGame } from "../clock";
import { hourOf } from "../world/hours";
import { isStreetEventId, STREET_EVENTS, type StreetEvent, type StreetEventId, streetEventAt } from "./events";
import { FESTIVALS, type FestivalDay, type FestivalId, festivalsOn, isFestivalId } from "./festivals";
import { isSeason, type Season, seasonOf } from "./season";
import { autoFareSurcharge, type GameDay, isWaterlogged, isWeather, type Weather, weatherAt } from "./weather";

/**
 * A preview of another day, for trying things out (dev URLs): `?date=2026-11-01T19:00` jumps the
 * World Clock to that game date, and `?season=`, `?weather=`, `?festival=` and `?event=` force
 * one thing each (`?event=none` for a quiet street). Only the client reads it; the server always
 * goes by the real clock.
 */
export type Preview = {
  now?: number;
  season?: Season;
  weather?: Weather;
  festival?: FestivalId;
  event?: StreetEventId | "none";
};

const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2})(?::(\d{2}))?)?$/;

/** The game instant a `?date=` value names, as a real timestamp, or null if it is not a date. */
export function previewDate(value: string): number | null {
  const m = DATE.exec(value.trim());
  if (!m) return null;
  const n = (i: number) => Number(m[i] ?? 0);
  const [year, month, day, hour, minute] = [n(1), n(2), n(3), n(4), n(5)];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59) return null;
  return gameToReal({ year, month, day, hour, minute });
}

/** Reads a preview from a query string ("?date=...&season=monsoon"); unknown values are ignored. */
export function parsePreview(search: string): Preview {
  const q = new URLSearchParams(search);
  const out: Preview = {};
  const date = q.get("date");
  const now = date ? previewDate(date) : null;
  if (now !== null) out.now = now;
  const season = q.get("season");
  if (season && isSeason(season)) out.season = season;
  const weather = q.get("weather");
  if (weather && isWeather(weather)) out.weather = weather;
  const festival = q.get("festival");
  if (festival && isFestivalId(festival)) out.festival = festival;
  const event = q.get("event");
  if (event && (event === "none" || isStreetEventId(event))) out.event = event;
  return out;
}

/** Everything about the day out in a street: season, weather, festivals and what is going on. */
export type WorldDay = {
  day: GameDay;
  hour: number;
  season: Season;
  weather: Weather;
  festivals: FestivalDay[];
  /** The street's event this hour (null without a place, or on a quiet hour). */
  event: StreetEvent | null;
  /** This street has a waterlogged stretch. */
  waterlogged: boolean;
};

/**
 * The day at a real instant, for a place (`kind:id`, or null when not in a street). `hour`
 * overrides the World Clock's hour (the dev `?hour=` pin); a preview overrides the rest.
 */
export function worldDay(placeKey: string | null, realMs: number, preview: Preview = {}, hour?: number): WorldDay {
  const t = realToGame(preview.now ?? realMs);
  const day: GameDay = { year: t.year, month: t.month, day: t.day };
  const h = hour ?? hourOf(t);
  const season = preview.season ?? seasonOf(day);
  const weather = preview.weather ?? weatherAt(day, h, season);
  const festivals: FestivalDay[] = preview.festival
    ? [{ festival: FESTIVALS[preview.festival], dayIndex: 0 }]
    : festivalsOn(day);
  const event =
    placeKey === null || preview.event === "none"
      ? null
      : preview.event
        ? STREET_EVENTS[preview.event]
        : streetEventAt(placeKey, day, h);
  const forcedRain = preview.weather === "rain" || (preview.season === "monsoon" && weather === "rain");
  const waterlogged = placeKey !== null && (forcedRain || isWaterlogged(placeKey, day, h));
  return { day, hour: h, season, weather, festivals, event, waterlogged };
}

/**
 * The weather's surcharge on a ride hailed in this street today (rain, a waterlogged road): what
 * `rideSurcharge` gives for the real World Clock, and what a dev preview's rain shows too.
 */
export function daySurcharge(day: Pick<WorldDay, "weather" | "waterlogged">): number {
  return autoFareSurcharge(day.weather, day.waterlogged);
}
