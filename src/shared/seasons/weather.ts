import { seededRng } from "../world/random";
import { type Season, seasonOf } from "./season";

/**
 * The weather over Delhi at a World Clock hour. It is the same for everyone and every device:
 * a pure function of the game date and hour. No smog meter here, only fog, sun, loo and rain.
 */
export type Weather = "clear" | "sunny" | "fog" | "breeze" | "heat" | "cloudy" | "drizzle" | "rain";

export const WEATHERS: readonly Weather[] = ["clear", "sunny", "fog", "breeze", "heat", "cloudy", "drizzle", "rain"];

export const WEATHER_INFO: Record<Weather, { name: string; emoji: string }> = {
  clear: { name: "Saaf aasmaan", emoji: "🌙" },
  sunny: { name: "Dhoop", emoji: "🌤️" },
  fog: { name: "Kohra", emoji: "🌫️" },
  breeze: { name: "Basant ki hawa", emoji: "🌸" },
  heat: { name: "Loo", emoji: "🥵" },
  cloudy: { name: "Badal", emoji: "☁️" },
  drizzle: { name: "Boonda-baandi", emoji: "🌦️" },
  rain: { name: "Baarish", emoji: "🌧️" },
};

export function isWeather(s: string): s is Weather {
  return (WEATHERS as readonly string[]).includes(s);
}

export type GameDay = { year: number; month: number; day: number };

const dayKey = (d: GameDay) => `${d.year}-${d.month}-${d.day}`;

/** How likely a winter day is to start and end in fog: January most of all. */
const FOG_CHANCE: Record<number, number> = { 12: 0.6, 1: 0.8, 2: 0.4, 11: 0.2 };
/** How likely a monsoon day is to rain at all. */
const RAIN_CHANCE: Record<number, number> = { 7: 0.6, 8: 0.6, 9: 0.35 };

/** A rainy day's downpour: from `start` for `hours` World Clock hours (it can run past midnight into nothing). */
export type RainSpell = { start: number; hours: number };

/** The day's downpour, or null on a dry day or outside the monsoon. */
export function rainSpell(d: GameDay, season: Season = seasonOf(d)): RainSpell | null {
  if (season !== "monsoon") return null;
  const rng = seededRng(`rain:${dayKey(d)}`);
  if (!rng.chance(RAIN_CHANCE[d.month] ?? 0.5)) return null;
  return { start: rng.int(6, 19), hours: rng.int(2, 5) };
}

/** Whether the day has fog (mornings to ten, and again after dark). */
export function foggyDay(d: GameDay, season: Season = seasonOf(d)): boolean {
  const p = FOG_CHANCE[d.month] ?? (season === "winter" ? 0.6 : 0);
  return p > 0 && seededRng(`fog:${dayKey(d)}`).chance(p);
}

const night = (hour: number) => hour < 6 || hour >= 19;

/** The weather at an hour (0 to 24, fractions allowed) of a game day. */
export function weatherAt(d: GameDay, hour: number, season: Season = seasonOf(d)): Weather {
  const h = Math.floor(((hour % 24) + 24) % 24);
  switch (season) {
    case "winter":
      if (foggyDay(d, season) && (h < 10 || h >= 20)) return "fog";
      return night(h) ? "clear" : "sunny";
    case "spring":
      return night(h) ? "clear" : "breeze";
    case "summer":
      if (h >= 11 && h < 17) return "heat";
      return night(h) ? "clear" : "sunny";
    case "monsoon": {
      const spell = rainSpell(d, season);
      if (spell) {
        if (h >= spell.start && h < spell.start + spell.hours) return "rain";
        if (h === spell.start - 1 || h === spell.start + spell.hours) return "drizzle";
      }
      return seededRng(`cloud:${dayKey(d)}:${h >> 2}`).chance(0.5) ? "cloudy" : night(h) ? "clear" : "sunny";
    }
    case "autumn":
      if (foggyDay(d, season) && h >= 22) return "fog";
      return night(h) ? "clear" : "sunny";
  }
}

/**
 * A street under water: on a rainy day, from when the rain starts to the end of the day, about
 * a third of the streets (the same ones for everyone) have a waterlogged stretch.
 */
export function isWaterlogged(placeKey: string, d: GameDay, hour: number): boolean {
  const spell = rainSpell(d);
  if (!spell || hour < spell.start) return false;
  return seededRng(`waterlogged:${placeKey}:${dayKey(d)}`).chance(0.35);
}

/** Autos charge more in the rain, more again when the road is under water. */
export function autoFareSurcharge(weather: Weather, waterlogged: boolean): number {
  const base = weather === "rain" ? 1.25 : weather === "drizzle" ? 1.1 : 1;
  return base + (waterlogged ? 0.15 : 0);
}

/** In fog the metro runs a little slower: each hop takes this much longer. */
export function metroSlowdown(weather: Weather): number {
  return weather === "fog" ? 1.25 : 1;
}

/**
 * The weather's surcharge on a ride hailed from `streetKey` (a place key; Home is `area:<id>`)
 * at game day `d`, `hour`: the same multiplier the Worker charges and the phone estimates.
 */
export function rideSurcharge(streetKey: string, d: GameDay, hour: number): number {
  return autoFareSurcharge(weatherAt(d, hour), isWaterlogged(streetKey, d, hour));
}
