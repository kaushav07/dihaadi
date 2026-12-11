import { describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../clock";
import {
  addMood,
  answerCall,
  CALL_CHANCE,
  callBack,
  callOn,
  FAMILY_START,
  MOOD_REST,
  missCall,
  missedCallText,
  moodAt,
  ringingAt,
  sendHomeMood,
} from "./family";

const NOW = gameToReal({ year: 2027, month: 3, day: 5, hour: 10, minute: 0 });

describe("mood", () => {
  it("rests at 60 and drifts back after a lift", () => {
    expect(moodAt(null, NOW)).toBe(MOOD_REST);
    const lifted = addMood(null, 10, NOW);
    expect(lifted.value).toBe(70);
    expect(moodAt(lifted, addGameMinutes(NOW, 1440))).toBe(67);
    expect(moodAt(lifted, addGameMinutes(NOW, 1440 * 10))).toBe(60);
  });
});

describe("family calls", () => {
  it("ring some evenings, the same for the same Player and day", () => {
    let calls = 0;
    for (let d = 1; d <= 28; d++) {
      const call = callOn("p1", { year: 2027, month: 3, day: d });
      if (!call) continue;
      calls++;
      expect(call.from).toBeGreaterThanOrEqual(19);
      expect(call.to).toBeLessThanOrEqual(23);
      expect(call.line.length).toBeGreaterThan(5);
    }
    expect(calls).toBeGreaterThan(28 * CALL_CHANCE * 0.4);
    expect(calls).toBeLessThan(28);
  });

  it("is ringing only during its window", () => {
    for (let d = 1; d <= 28; d++) {
      const call = callOn("p1", { year: 2027, month: 3, day: d });
      if (!call) continue;
      const at = gameToReal({ year: 2027, month: 3, day: d, hour: call.from, minute: 5 });
      expect(ringingAt("p1", at)?.id).toBe(call.id);
      expect(ringingAt("p1", gameToReal({ year: 2027, month: 3, day: d, hour: 9, minute: 0 }))).toBeNull();
      return;
    }
  });

  it("picking up lifts the mood; a call counts once", () => {
    const first = answerCall(FAMILY_START, "2027-03-05", 6);
    expect(first.mood).toBe(6);
    expect(answerCall(first.state, "2027-03-05", 6).mood).toBe(0);
  });

  it("missing a couple is fine; three in a row dips gently", () => {
    let state = FAMILY_START;
    const moods = [];
    for (const id of ["a", "b", "c", "d"]) {
      const r = missCall(state, id);
      state = r.state;
      moods.push(r.mood);
    }
    expect(moods).toEqual([0, 0, -2, -2]);
    expect(missedCallText("Mummy", 3)).toContain("❤️");
    const back = callBack(state);
    expect(back.state.missedStreak).toBe(0);
    expect(back.mood).toBeGreaterThan(0);
  });

  it("sending money home feels good, more for more", () => {
    expect(sendHomeMood(5_000)).toBeGreaterThan(sendHomeMood(1_000));
  });
});
