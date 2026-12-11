import { describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import { FESTIVALS } from "../../shared/seasons/festivals";
import { gameClockLabel, seasonLabel } from "./Hud";

describe("gameClockLabel", () => {
  it("shows the game date and a 24-hour time", () => {
    const real = gameToReal({ year: 2027, month: 3, day: 14, hour: 9, minute: 5 });
    expect(gameClockLabel(real)).toBe("14 Mar 2027 · 09:05");
  });
});

describe("seasonLabel", () => {
  it("shows the season and weather, and the festival when there is one", () => {
    const plain = seasonLabel({ season: "monsoon", weather: "rain", festivals: [] });
    expect(plain.text).toBe("Barsaat");
    expect(plain.icons).toBe("🌧️🌧️");
    expect(plain.title).toContain("Baarish");
    const diwali = seasonLabel({
      season: "autumn",
      weather: "clear",
      festivals: [{ festival: FESTIVALS.diwali, dayIndex: 2 }],
    });
    expect(diwali.text).toBe("Diwali");
    expect(diwali.title).toContain("Gulabi Thand");
  });

  it("adds a good mood", () => {
    const happy = seasonLabel(
      { season: "winter", weather: "fog", festivals: [] },
      { label: "Mast", emoji: "😄", value: 85 },
    );
    expect(happy.icons.endsWith("😄")).toBe(true);
    expect(happy.title).toContain("Mood: Mast (85/100, work +5%)");
  });
});
