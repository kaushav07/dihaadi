import { z } from "zod";
import facts from "../../data/metro/metro.json";
import { realMsPerGameDay, realToGame, startOfGameDay } from "./clock";
import { DEFAULT_MINUTES_PER_HOP, hopMinutes } from "./metro-fares";
import type { MetroLine } from "./schema/map";
import { metroSlowdown, weatherAt } from "./seasons/weather";
import { hourOf } from "./world/hours";

/**
 * How the Delhi Metro really runs (data/metro/metro.json): each line's headways and first and
 * last trains, the smart card's rules and its discount. Pure, so the station, the platform
 * board and the server agree on every train and every rupee.
 */

const Clock = z.string().regex(/^\d\d:\d\d$/);
const LineTimetable = z.object({
  peak: z.number().positive(),
  offPeak: z.number().positive(),
  sunday: z.number().positive(),
  first: Clock,
  last: Clock,
  sundayFirst: Clock,
  estimate: z.string().optional(),
});
const MetroFacts = z.object({
  peakHours: z.array(z.object({ from: Clock, to: Clock })),
  lines: z.record(z.string(), LineTimetable),
  card: z.object({
    deposit: z.number().int().positive(),
    minInitialValue: z.number().int().positive(),
    minRecharge: z.number().int().positive(),
    rechargeStep: z.number().int().positive(),
    maxBalance: z.number().int().positive(),
    minEntryBalance: z.number().int().positive(),
    discount: z.number().min(0).max(1),
    offPeakExtraDiscount: z.number().min(0).max(1),
  }),
  token: z.object({ entryWithinMinutes: z.number().positive(), sameStationExitMinutes: z.number().positive() }),
  sources: z.array(z.string()),
});

export type LineTimetable = z.infer<typeof LineTimetable>;
export const metroFacts = MetroFacts.parse(facts);
export const CARD = metroFacts.card;

/** "05:30" to minutes after midnight. */
export function clockMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** "HH:MM" for minutes after midnight (wrapping past midnight). */
export function clockText(minuteOfDay: number): string {
  const m = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Where the World Clock is: minutes after game midnight (with fractions) and the weekday (0 = Sunday). */
/**
 * A moment on the World Clock as the timetable sees it. `slowdown` is the weather's drag on the
 * trains (1.25 in fog, see `metroSlowdown`); left out, 1.
 */
export type GameMoment = { minuteOfDay: number; weekday: number; slowdown?: number };

export function gameMoment(realMs: number): GameMoment {
  const t = realToGame(realMs);
  const start = startOfGameDay(t.year, t.month, t.day);
  const minuteOfDay = ((realMs - start) / realMsPerGameDay(t.year, t.month)) * 1440;
  return { minuteOfDay, weekday: t.weekday, slowdown: fogSlowdown(realMs) };
}

/** How much the weather slows the trains at a real instant: winter fog makes every hop longer. */
export function fogSlowdown(realMs: number): number {
  const t = realToGame(realMs);
  return metroSlowdown(weatherAt(t, hourOf(t)));
}

/** Peak hours, when trains run closest together and the card's off-peak discount stops. */
export function isPeak(minuteOfDay: number): boolean {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  return metroFacts.peakHours.some((p) => m >= clockMinutes(p.from) && m < clockMinutes(p.to));
}

/** A line's timetable; a line without one runs like an off-peak Blue Line branch. */
export function timetable(lineId: string): LineTimetable {
  return (metroFacts.lines[lineId] ?? metroFacts.lines["blue-branch"]) as LineTimetable;
}

/** Minutes between trains at that moment. Sundays run the Sunday headway all day. */
export function headwayAt(lineId: string, minuteOfDay: number, weekday: number): number {
  const t = timetable(lineId);
  if (weekday === 0) return t.sunday;
  return isPeak(minuteOfDay) ? t.peak : t.offPeak;
}

const originCache = new Map<string, number[]>();

/** Minutes after midnight each train of the day leaves the line's terminus, first to last. */
export function originDepartures(lineId: string, weekday: number): number[] {
  const key = `${lineId}|${weekday === 0 ? "sun" : "wk"}`;
  const cached = originCache.get(key);
  if (cached) return cached;
  const t = timetable(lineId);
  const first = clockMinutes(weekday === 0 ? t.sundayFirst : t.first);
  const last = clockMinutes(t.last);
  const out: number[] = [];
  for (let at = first; at <= last + 1e-9; at += headwayAt(lineId, at, weekday)) out.push(at);
  originCache.set(key, out);
  return out;
}

/** "up" runs toward the line's last station in data order; "down" toward its first. */
export type Heading = "up" | "down";

/** Where a station sits on a line (its first appearance), or -1. */
export function stopIndex(line: Pick<MetroLine, "stations">, stationId: string): number {
  return line.stations.indexOf(stationId);
}

/** The terminus a train on that heading runs to. */
export function terminusOf(line: Pick<MetroLine, "stations">, heading: Heading): string {
  return (heading === "up" ? line.stations[line.stations.length - 1] : line.stations[0]) as string;
}

/** Which way to ride a line from one station to another, or null if they are not both on it. */
export function headingBetween(line: Pick<MetroLine, "stations">, from: string, to: string): Heading | null {
  const a = stopIndex(line, from);
  if (a === -1) return null;
  const up = line.stations.indexOf(to, a + 1);
  if (up !== -1) return "up";
  const down = line.stations.lastIndexOf(to, a - 1);
  return a > 0 && down !== -1 ? "down" : null;
}

/** Stops ridden along a line from one station to another, or null. */
export function hopsBetween(line: Pick<MetroLine, "stations">, from: string, to: string): number | null {
  const a = stopIndex(line, from);
  const heading = headingBetween(line, from, to);
  if (heading === null) return null;
  const b = heading === "up" ? line.stations.indexOf(to, a + 1) : line.stations.lastIndexOf(to, a - 1);
  return Math.abs(b - a);
}

/**
 * Every station a train calls at or runs through from one station to another along a line, both
 * ends included, in riding order; [] if they are not both on it. A station listed twice on a looping
 * line appears once.
 */
export function stationsRidden(line: Pick<MetroLine, "stations">, from: string, to: string): string[] {
  const a = stopIndex(line, from);
  const heading = headingBetween(line, from, to);
  if (heading === null) return [];
  const b = heading === "up" ? line.stations.indexOf(to, a + 1) : line.stations.lastIndexOf(to, a - 1);
  const run = heading === "up" ? line.stations.slice(a, b + 1) : line.stations.slice(b, a + 1).reverse();
  return [...new Set(run)];
}

/** The stations a train on that heading still calls at after this one, in order. */
export function stopsAhead(line: Pick<MetroLine, "stations">, stationId: string, heading: Heading): string[] {
  const a = stopIndex(line, stationId);
  if (a === -1) return [];
  const rest = heading === "up" ? line.stations.slice(a + 1) : line.stations.slice(0, a).reverse();
  return [...new Set(rest)].filter((id) => id !== stationId);
}

export type TrainCall = {
  /** Game minutes from now until the train pulls in (0 if it is in now). */
  inMinutes: number;
  /** Minutes after midnight it arrives (may pass 1440 for a train after midnight). */
  at: number;
  terminusId: string;
  /** Running late in fog (the board says so). */
  delayed?: boolean;
};

/**
 * The next trains calling at a station on a heading, by the timetable: each train leaves the
 * terminus on schedule and takes hopMinutes(line) a stop. A train counts as "here" until it has
 * been at the platform `dwell` minutes. Empty when the line has stopped for the night (or not
 * started) and no train comes within the next `horizon` minutes.
 */
export function nextTrains(
  line: Pick<MetroLine, "id" | "stations">,
  stationId: string,
  heading: Heading,
  now: GameMoment,
  count = 3,
  dwell = 0,
  horizon = 12 * 60,
): TrainCall[] {
  const idx = stopIndex(line, stationId);
  if (idx === -1) return [];
  if (heading === "up" && idx === line.stations.length - 1) return [];
  if (heading === "down" && idx === 0) return [];
  // In fog every hop takes longer, so a train reaches stations down the line later: the same
  // slowdown `metroRideMinutes` charges a ride.
  const slowdown = now.slowdown ?? 1;
  const offset = (heading === "up" ? idx : line.stations.length - 1 - idx) * hopMinutes(line.id) * slowdown;
  const delayed = slowdown > 1 ? { delayed: true } : {};
  const terminusId = terminusOf(line, heading);
  const out: TrainCall[] = [];
  // Yesterday's late trains still running after midnight, then today's.
  const yesterday = (now.weekday + 6) % 7;
  const days: { list: number[]; shift: number }[] = [
    { list: originDepartures(line.id, yesterday), shift: -1440 },
    { list: originDepartures(line.id, now.weekday), shift: 0 },
  ];
  for (const { list, shift } of days) {
    for (const dep of list) {
      const at = dep + shift + offset;
      const inMinutes = at - now.minuteOfDay;
      if (inMinutes < -dwell) continue;
      if (inMinutes > horizon) break;
      out.push({ inMinutes: Math.max(0, inMinutes), at, terminusId, ...delayed });
      if (out.length >= count) return out;
    }
  }
  return out;
}

/** True while the line runs trains (from the first train out to the last one in). */
export function inService(line: Pick<MetroLine, "id" | "stations">, stationId: string, now: GameMoment): boolean {
  return (["up", "down"] as const).some((h) => nextTrains(line, stationId, h, now, 1, 0, 30).length > 0);
}

/** What a smart card pays for a fare: 10% off, and another 10% off outside peak hours. Whole rupees. */
export function cardFare(fare: number, minuteOfDay: number): number {
  const off = CARD.discount + (isPeak(minuteOfDay) ? 0 : CARD.offPeakExtraDiscount);
  return Math.round(fare * (1 - off));
}

/** A recharge the counter accepts: at least the minimum, in steps, keeping the card under its cap. */
export function validRecharge(amount: number, balance: number, first = false): boolean {
  const min = first ? CARD.minInitialValue : CARD.minRecharge;
  return (
    Number.isInteger(amount) && amount >= min && amount % CARD.rechargeStep === 0 && balance + amount <= CARD.maxBalance
  );
}

/**
 * World Clock minutes to ride `hops` stops, boarding at a real instant: MINUTES_PER_HOP a stop,
 * a little longer when winter fog slows the trains.
 */
export function metroRideMinutes(hops: number, realMs: number, minutesPerHop = DEFAULT_MINUTES_PER_HOP): number {
  return Math.ceil(hops * minutesPerHop * fogSlowdown(realMs));
}
