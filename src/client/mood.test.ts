import { afterEach, describe, expect, it } from "vitest";
import { addGameMinutes } from "../shared/clock";
import { forgetMood, moodNow, noteMood, onMood } from "./mood";

afterEach(forgetMood);

describe("mood", () => {
  const now = Date.UTC(2027, 4, 1);

  it("shows the server's mood only when it is worth a badge", () => {
    expect(moodNow(now)).toBeNull();
    noteMood(60, now);
    expect(moodNow(now)).toBeNull();
    noteMood(84, now);
    expect(moodNow(now)).toEqual({ label: "Mast", emoji: "😄", value: 84 });
    noteMood(30, now);
    expect(moodNow(now)?.label).toBe("Udaas");
  });

  it("drifts back to rest like the server, so Mast wears off", () => {
    noteMood(82, now);
    expect(moodNow(addGameMinutes(now, 60))?.label).toBe("Mast");
    expect(moodNow(addGameMinutes(now, 24 * 60))).toBeNull();
  });

  it("tells listeners when a new value arrives", () => {
    let calls = 0;
    const off = onMood(() => calls++);
    noteMood(70, now);
    off();
    noteMood(71, now);
    expect(calls).toBe(1);
  });
});
