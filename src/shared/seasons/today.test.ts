import { describe, expect, it } from "vitest";
import { gameToReal, realToGame } from "../clock";
import { daySurcharge, parsePreview, previewDate, worldDay } from "./today";
import { rideSurcharge } from "./weather";

describe("preview", () => {
  it("reads a game date", () => {
    const ms = previewDate("2026-11-01T19:00");
    expect(ms).not.toBeNull();
    const t = realToGame(ms as number);
    expect([t.year, t.month, t.day, t.hour, t.minute]).toEqual([2026, 11, 1, 19, 0]);
    expect(previewDate("2027-02-30")).toBeNull();
    expect(previewDate("tomorrow")).toBeNull();
  });

  it("reads the overrides and ignores nonsense", () => {
    expect(parsePreview("?season=monsoon&festival=diwali&weather=rain&event=baraat")).toEqual({
      season: "monsoon",
      festival: "diwali",
      weather: "rain",
      event: "baraat",
    });
    expect(parsePreview("?season=smog&festival=nope&event=riot")).toEqual({});
    expect(parsePreview("?event=none").event).toBe("none");
  });
});

describe("worldDay", () => {
  const diwali = gameToReal({ year: 2027, month: 10, day: 29, hour: 20, minute: 0 });

  it("puts the season, weather and festivals together", () => {
    const w = worldDay("area:laxmi-nagar", diwali);
    expect(w.season).toBe("autumn");
    expect(w.festivals.map((f) => f.festival.id)).toContain("diwali");
    expect(w.hour).toBe(20);
  });

  it("lets a preview force things", () => {
    const w = worldDay("area:laxmi-nagar", diwali, {
      season: "monsoon",
      weather: "rain",
      festival: "holi",
      event: "cow",
    });
    expect(w.season).toBe("monsoon");
    expect(w.weather).toBe("rain");
    expect(w.waterlogged).toBe(true);
    expect(w.festivals.map((f) => f.festival.id)).toEqual(["holi"]);
    expect(w.event?.id).toBe("cow");
    expect(worldDay("area:laxmi-nagar", diwali, { event: "none" }).event).toBeNull();
  });

  it("jumps to a previewed date", () => {
    const now = previewDate("2027-01-26T10:00") as number;
    const w = worldDay(null, 0, { now });
    expect(w.season).toBe("winter");
    expect(w.festivals.map((f) => f.festival.id)).toEqual(["republic-day"]);
    expect(w.event).toBeNull();
  });
});

describe("daySurcharge", () => {
  it("puts the rain fare on a previewed monsoon downpour", () => {
    const day = worldDay("area:laxmi-nagar", Date.now(), parsePreview("?season=monsoon&weather=rain"), 12);
    expect(daySurcharge(day)).toBeGreaterThanOrEqual(1.25);
  });

  it("matches the Worker's rideSurcharge without a preview", () => {
    for (let h = 0; h < 24; h += 1) {
      const ms = gameToReal({ year: 2027, month: 8, day: 3, hour: h, minute: 0 });
      const day = worldDay("area:laxmi-nagar", ms, {}, h);
      expect(daySurcharge(day)).toBe(rideSurcharge("area:laxmi-nagar", day.day, h));
    }
  });
});
