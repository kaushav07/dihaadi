import { describe, expect, it } from "vitest";
import { gameToReal } from "./clock";
import { ncrMap } from "./map";
import { MINUTES_PER_HOP } from "./metro";
import {
  CARD,
  cardFare,
  clockMinutes,
  clockText,
  gameMoment,
  headingBetween,
  headwayAt,
  hopsBetween,
  inService,
  isPeak,
  metroFacts,
  metroRideMinutes,
  nextTrains,
  originDepartures,
  stationsRidden,
  stopsAhead,
  validRecharge,
} from "./metro-rules";
import { foggyDay } from "./seasons/weather";

const line = (id: string) => {
  const l = ncrMap.lines.find((x) => x.id === id);
  if (!l) throw new Error(id);
  return l;
};
const MONDAY = 1;

describe("metro facts", () => {
  it("has a timetable for every line on the map", () => {
    for (const l of ncrMap.lines) expect(metroFacts.lines[l.id], l.id).toBeDefined();
  });

  it("knows the Pink Line runs about every 7 minutes, 8 on Sundays", () => {
    expect(headwayAt("pink", clockMinutes("09:00"), MONDAY)).toBe(6.5);
    expect(headwayAt("pink", clockMinutes("14:00"), MONDAY)).toBe(7);
    expect(headwayAt("pink", clockMinutes("14:00"), 0)).toBeCloseTo(8.2);
  });

  it("puts peak hours at 8-12 and 17-21", () => {
    expect(isPeak(clockMinutes("07:59"))).toBe(false);
    expect(isPeak(clockMinutes("08:00"))).toBe(true);
    expect(isPeak(clockMinutes("12:30"))).toBe(false);
    expect(isPeak(clockMinutes("18:00"))).toBe(true);
  });

  it("formats clock times", () => {
    expect(clockText(clockMinutes("05:30"))).toBe("05:30");
    expect(clockText(1440 + 5)).toBe("00:05");
  });
});

describe("timetable", () => {
  it("runs the first train at the first time and none after the last", () => {
    const deps = originDepartures("yellow", MONDAY);
    expect(deps[0]).toBe(clockMinutes("05:45"));
    expect(deps.at(-1)).toBeLessThanOrEqual(clockMinutes("23:00"));
    expect(originDepartures("pink", 0)[0]).toBe(clockMinutes("08:00"));
  });

  it("finds the next trains, the first one within a headway", () => {
    const pink = line("pink");
    const station = pink.stations[5] as string;
    const calls = nextTrains(pink, station, "up", { minuteOfDay: clockMinutes("10:00"), weekday: MONDAY }, 3);
    expect(calls).toHaveLength(3);
    expect(calls[0]?.inMinutes).toBeLessThanOrEqual(6.5);
    expect((calls[1]?.at ?? 0) - (calls[0]?.at ?? 0)).toBeCloseTo(6.5);
    expect(calls[0]?.terminusId).toBe(pink.stations.at(-1));
  });

  it("has no trains in the small hours, and none from a terminus onward", () => {
    const yellow = line("yellow");
    const mid = yellow.stations[10] as string;
    const night = { minuteOfDay: clockMinutes("02:30"), weekday: MONDAY };
    expect(inService(yellow, mid, night)).toBe(false);
    expect(nextTrains(yellow, mid, "up", night, 1, 0, 60)).toEqual([]);
    expect(inService(yellow, mid, { minuteOfDay: clockMinutes("13:00"), weekday: MONDAY })).toBe(true);
    expect(nextTrains(yellow, yellow.stations[0] as string, "down", { minuteOfDay: 600, weekday: 1 })).toEqual([]);
  });

  it("works out heading, hops and the stops ahead", () => {
    const yellow = line("yellow");
    const [a, b, c] = yellow.stations as [string, string, string];
    expect(headingBetween(yellow, a, c)).toBe("up");
    expect(headingBetween(yellow, c, a)).toBe("down");
    expect(headingBetween(yellow, a, "not-on-line")).toBeNull();
    expect(hopsBetween(yellow, a, c)).toBe(2);
    expect(stopsAhead(yellow, b, "down")).toEqual([a]);
  });

  it("lists every station a ride calls at or passes, both ends included", () => {
    const yellow = line("yellow");
    const [a, b, c] = yellow.stations as [string, string, string];
    expect(stationsRidden(yellow, a, c)).toEqual([a, b, c]);
    expect(stationsRidden(yellow, c, a)).toEqual([c, b, a]);
    expect(stationsRidden(yellow, a, "not-on-line")).toEqual([]);
    expect(stationsRidden(line("blue-branch"), "laxmi-nagar", "karkarduma")).toEqual([
      "laxmi-nagar",
      "nirman-vihar",
      "preet-vihar",
      "karkarduma",
    ]);
  });

  it("reads the World Clock as a minute of the day", () => {
    const real = gameToReal({ year: 2027, month: 3, day: 2, hour: 9, minute: 15 });
    const m = gameMoment(real);
    expect(m.minuteOfDay).toBeCloseTo(9 * 60 + 15, 1);
  });
});

describe("smart card", () => {
  it("takes 10% off at peak and 20% off-peak", () => {
    expect(cardFare(43, clockMinutes("09:00"))).toBe(39);
    expect(cardFare(43, clockMinutes("14:00"))).toBe(34);
  });

  it("checks recharges against the minimum, the step and the cap", () => {
    expect(validRecharge(100, 0, true)).toBe(true);
    expect(validRecharge(50, 0, true)).toBe(false);
    expect(validRecharge(130, 0)).toBe(false);
    expect(validRecharge(200, CARD.maxBalance - 100)).toBe(false);
  });
});

describe("metroRideMinutes", () => {
  it("takes MINUTES_PER_HOP a stop, longer in fog", () => {
    const fogDay = Array.from({ length: 28 }, (_, i) => ({ year: 2027, month: 1, day: i + 1 })).find((d) =>
      foggyDay(d),
    );
    expect(fogDay).toBeDefined();
    if (!fogDay) return;
    const foggyMorning = gameToReal({ ...fogDay, hour: 7, minute: 0 });
    const summerNoon = gameToReal({ year: 2027, month: 5, day: 3, hour: 12, minute: 0 });
    expect(metroRideMinutes(5, summerNoon)).toBe(5 * MINUTES_PER_HOP);
    expect(metroRideMinutes(5, foggyMorning)).toBeGreaterThan(5 * MINUTES_PER_HOP);
  });

  it("puts the same fog on the departure board: trains reach stations down the line later", () => {
    const fogDay = Array.from({ length: 28 }, (_, i) => ({ year: 2027, month: 1, day: i + 1 })).find((d) =>
      foggyDay(d),
    );
    if (!fogDay) throw new Error("no fog in January");
    const foggyMorning = gameToReal({ ...fogDay, hour: 7, minute: 0 });
    const moment = gameMoment(foggyMorning);
    expect(moment.slowdown).toBe(1.25);
    expect(metroRideMinutes(4, foggyMorning)).toBe(Math.ceil(4 * MINUTES_PER_HOP * (moment.slowdown ?? 1)));
    const line = ncrMap.lines.find((l) => l.id === "blue");
    if (!line) throw new Error("no blue line");
    const station = line.stations[20] as string;
    const clear = nextTrains(line, station, "up", { ...moment, slowdown: 1 }, 1)[0];
    const foggy = nextTrains(line, station, "up", moment, 1)[0];
    expect(foggy?.delayed).toBe(true);
    expect(clear?.delayed).toBeUndefined();
    expect(foggy && clear && (foggy.at - clear.at + 1440) % 1440 !== 0).toBe(true);
  });
});
