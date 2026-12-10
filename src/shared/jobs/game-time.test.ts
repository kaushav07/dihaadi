import { describe, expect, it } from "vitest";
import { gameToReal, REAL_DAY_MS, realToGame, startOfGameMonth } from "../clock";
import { addGameDays, gameDateKey, gameDaysBetween, gameMonthKey, gameMonthOf, parseGameMonthKey } from "./game-time";

describe("game months", () => {
  it("keys and parses game months", () => {
    const at = startOfGameMonth(2027, 3) + 1000;
    expect(gameMonthOf(at)).toEqual({ year: 2027, month: 3 });
    expect(gameMonthKey({ year: 2027, month: 3 })).toBe("2027-03");
    expect(parseGameMonthKey("2027-03")).toEqual({ year: 2027, month: 3 });
    expect(parseGameMonthKey("2027-13")).toBeNull();
    expect(parseGameMonthKey("27-3")).toBeNull();
    expect(gameDateKey(at)).toBe("2027-03-01");
  });
});

describe("addGameDays", () => {
  it("adds game days inside a month, keeping the time of day", () => {
    const from = gameToReal({ year: 2027, month: 1, day: 10, hour: 14, minute: 30 });
    expect(realToGame(addGameDays(from, 3))).toMatchObject({ month: 1, day: 13, hour: 14, minute: 30 });
  });

  it("crosses into the next game month", () => {
    const from = gameToReal({ year: 2027, month: 1, day: 30, hour: 9, minute: 0 });
    expect(realToGame(addGameDays(from, 3))).toMatchObject({ month: 2, day: 2, hour: 9 });
  });

  it("makes 3 game days about a tenth of a real day", () => {
    const from = startOfGameMonth(2027, 4);
    expect(addGameDays(from, 3) - from).toBe(Math.ceil((3 * REAL_DAY_MS) / 30));
  });
});

describe("gameDaysBetween", () => {
  it("counts whole game days across months", () => {
    const a = gameToReal({ year: 2027, month: 1, day: 1, hour: 0, minute: 0 });
    const b = gameToReal({ year: 2028, month: 1, day: 1, hour: 0, minute: 0 });
    expect(gameDaysBetween(a, b)).toBe(365);
    expect(gameDaysBetween(a, addGameDays(a, 40))).toBe(40);
    expect(gameDaysBetween(b, a)).toBe(0);
  });
});
