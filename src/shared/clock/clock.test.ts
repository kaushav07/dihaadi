import { describe, expect, it } from "vitest";
import {
  addGameMinutes,
  gameMinutesBetween,
  clockOffset,
  correctedNow,
  daysInMonth,
  gameToReal,
  isLeapYear,
  REAL_DAY_MS,
  realMsPerGameDay,
  realMsPerGameHour,
  realToGame,
  startOfGameDay,
  startOfGameMonth,
  WORLD_EPOCH_REAL_MS,
} from "./index";

const E = WORLD_EPOCH_REAL_MS;
const MIN = 60_000;

describe("epoch", () => {
  it("starts at 2027-01-01 00:00 on a Friday", () => {
    expect(realToGame(E)).toEqual({
      year: 2027,
      month: 1,
      day: 1,
      hour: 0,
      minute: 0,
      weekday: 5,
    });
  });
});

describe("rollovers", () => {
  it("rolls the game day inside a 31-day month", () => {
    const dayMs = Math.ceil(REAL_DAY_MS / 31);
    expect(realToGame(E + dayMs - 1).day).toBe(1);
    expect(realToGame(E + dayMs).day).toBe(2);
    expect(realToGame(E + dayMs).weekday).toBe(6);
  });

  it("rolls the month every real day", () => {
    expect(realToGame(E + REAL_DAY_MS - 1)).toMatchObject({
      month: 1,
      day: 31,
      hour: 23,
      minute: 59,
    });
    expect(realToGame(E + REAL_DAY_MS)).toMatchObject({
      month: 2,
      day: 1,
      hour: 0,
    });
  });

  it("rolls the year after 12 real days", () => {
    expect(realToGame(E + 12 * REAL_DAY_MS - 1)).toMatchObject({
      year: 2027,
      month: 12,
      day: 31,
    });
    expect(realToGame(E + 12 * REAL_DAY_MS)).toMatchObject({
      year: 2028,
      month: 1,
      day: 1,
    });
  });

  it("gives February 28 days in a non-leap year and 29 in a leap year", () => {
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2400)).toBe(true);
    const feb2027 = startOfGameMonth(2027, 2);
    expect(realToGame(feb2027 + REAL_DAY_MS - 1)).toMatchObject({
      month: 2,
      day: 28,
    });
    const feb2028 = startOfGameMonth(2028, 2);
    expect(realToGame(feb2028 + REAL_DAY_MS - 1)).toMatchObject({
      month: 2,
      day: 29,
    });
    expect(realToGame(feb2028 + REAL_DAY_MS)).toMatchObject({
      month: 3,
      day: 1,
    });
  });

  it("handles instants before the epoch", () => {
    expect(realToGame(E - 1)).toMatchObject({
      year: 2026,
      month: 12,
      day: 31,
      hour: 23,
      minute: 59,
    });
  });
});

describe("durations", () => {
  it("makes a 9-hour workday about 18 real minutes in a 30-day month", () => {
    expect((9 * realMsPerGameHour(2027, 4)) / MIN).toBeCloseTo(18, 5);
  });

  it("makes a game day about 48 real minutes in a 30-day month", () => {
    expect(realMsPerGameDay(2027, 4) / MIN).toBeCloseTo(48, 5);
  });

  it("scales game day length with the month", () => {
    expect(realMsPerGameDay(2027, 2)).toBeGreaterThan(realMsPerGameDay(2027, 1));
    expect(realMsPerGameDay(2028, 2) * 29).toBeCloseTo(REAL_DAY_MS, 5);
  });

  it("starts game days at the right real instants", () => {
    expect(startOfGameDay(2027, 4, 1)).toBe(startOfGameMonth(2027, 4));
    const d = Math.ceil(startOfGameDay(2027, 4, 11));
    expect(realToGame(d)).toMatchObject({ month: 4, day: 11, hour: 0 });
    expect(realToGame(d - 1)).toMatchObject({ month: 4, day: 10, hour: 23 });
  });

  it("has 365 game days in a non-leap year", () => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += daysInMonth(2027, m);
    expect(total).toBe(365);
  });
});

describe("round trip", () => {
  it("returns the same game time for sampled minutes", () => {
    for (const [year, month] of [
      [2027, 1],
      [2027, 2],
      [2027, 4],
      [2028, 2],
      [2030, 12],
    ] as const) {
      const dim = daysInMonth(year, month);
      for (const day of [1, 2, Math.floor(dim / 2), dim]) {
        for (let hour = 0; hour < 24; hour += 5) {
          for (const minute of [0, 1, 29, 59]) {
            const real = gameToReal({ year, month, day, hour, minute });
            expect(realToGame(real)).toMatchObject({
              year,
              month,
              day,
              hour,
              minute,
            });
          }
        }
      }
    }
  });

  it("maps real time to a game time that maps back within a minute", () => {
    for (const real of [E, E + 12_345_678, E + 400 * REAL_DAY_MS + 999]) {
      const back = gameToReal(realToGame(real));
      expect(back).toBeLessThanOrEqual(real);
      expect(real - back).toBeLessThan(2 * MIN);
    }
  });

  it("rejects invalid days", () => {
    expect(() => gameToReal({ year: 2027, month: 2, day: 29, hour: 0, minute: 0 })).toThrow(RangeError);
  });
});

describe("drift", () => {
  it("computes an offset and corrects the client clock", () => {
    const offset = clockOffset(1_000_500, 1_000_000);
    expect(offset).toBe(500);
    expect(correctedNow(offset, 2_000_000)).toBe(2_000_500);
  });
});

describe("addGameMinutes", () => {
  it("adds game minutes at the current month's speed", () => {
    // January has 31 days, so a game minute lasts 60_000 / 31 real ms.
    const start = startOfGameDay(2027, 1, 10);
    const end = addGameMinutes(start, 90);
    expect(realToGame(end)).toMatchObject({ day: 10, hour: 1, minute: 30 });
    expect(end - start).toBe(Math.ceil((90 * MIN) / 31));
  });

  it("carries across a month boundary at each month's speed", () => {
    const start = gameToReal({ year: 2027, month: 1, day: 31, hour: 23, minute: 30 });
    const end = addGameMinutes(start, 60);
    expect(realToGame(end)).toMatchObject({ month: 2, day: 1, hour: 0, minute: 30 });
  });

  it("returns the same instant for zero minutes and rejects negatives", () => {
    expect(addGameMinutes(E, 0)).toBe(E);
    expect(() => addGameMinutes(E, -1)).toThrow(RangeError);
  });
});

describe("gameMinutesBetween", () => {
  it("undoes addGameMinutes, across month boundaries too", () => {
    const start = Date.UTC(2027, 0, 1, 23, 0);
    for (const minutes of [0, 90, 24 * 60, 40 * 24 * 60]) {
      expect(gameMinutesBetween(start, addGameMinutes(start, minutes))).toBe(minutes);
    }
  });

  it("is 0 backwards", () => {
    expect(gameMinutesBetween(Date.UTC(2027, 0, 2), Date.UTC(2027, 0, 1))).toBe(0);
  });

  it("counts a real day as a whole game month", () => {
    // January has 31 days: one real day is 31 game days.
    expect(gameMinutesBetween(Date.UTC(2027, 0, 1), Date.UTC(2027, 0, 2))).toBe(31 * 24 * 60);
  });
});
