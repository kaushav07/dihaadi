import { describe, expect, it } from "vitest";
import { FESTIVALS } from "../../shared/seasons/festivals";
import { soundscape } from "./scape";

const day = (hour: number, ids: (keyof typeof FESTIVALS)[] = [], weather: "clear" | "rain" = "clear") => ({
  hour,
  weather,
  festivals: ids.map((id) => ({ festival: FESTIVALS[id], dayIndex: 0 })),
});

describe("the soundscape for a scene", () => {
  it("puts the ambience and the day's festival together", () => {
    const s = soundscape("street", day(20, ["diwali"]));
    expect(s.mix.traffic).toBeGreaterThan(0);
    expect(s.cue).toBe("bells");
  });

  it("adds rain when the game's weather is rain", () => {
    expect(soundscape("park", day(15, [], "rain")).mix.rain).toBeGreaterThan(0);
    expect(soundscape("park", day(15)).mix.rain ?? 0).toBe(0);
  });

  it("has no festival music at work", () => {
    expect(soundscape("office", day(11, ["holi"])).cue).toBeNull();
  });
});
