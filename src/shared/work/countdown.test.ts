import { describe, expect, it } from "vitest";
import { addGameMinutes, startOfGameDay } from "../clock";
import { formatGameDuration, gameMinutesBetween } from "./countdown";

describe("gameMinutesBetween", () => {
  it("measures game time, across game days and months", () => {
    const start = startOfGameDay(2027, 4, 29);
    expect(gameMinutesBetween(start, addGameMinutes(start, 90))).toBe(90);
    expect(gameMinutesBetween(start, addGameMinutes(start, 72 * 60))).toBe(72 * 60);
    expect(gameMinutesBetween(addGameMinutes(start, 60), start)).toBe(-60);
  });
});

describe("formatGameDuration", () => {
  it("formats days, hours and minutes", () => {
    expect(formatGameDuration(45)).toBe("45m");
    expect(formatGameDuration(200)).toBe("3h 20m");
    expect(formatGameDuration(1440 + 4 * 60 + 5)).toBe("1d 4h");
    expect(formatGameDuration(-5)).toBe("0m");
  });
});
