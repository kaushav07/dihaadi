import { describe, expect, it } from "vitest";
import { gameToReal } from "../clock";
import { CHAPTERS } from "./chapters";
import { attempt, FULL_RUN_ODDS, type HorrorState, isNight, newHorror, nightKey, P_CHAPTER } from "./rules";

const at = (day: number, hour: number) => gameToReal({ year: 2027, month: 2, day, hour, minute: 0 });
const pass = () => 0;
const ch = (i: number) => CHAPTERS[i] as (typeof CHAPTERS)[number];

describe("horror odds", () => {
  it("nine chapter odds multiply to 0.1%", () => {
    expect(CHAPTERS).toHaveLength(9);
    expect(P_CHAPTER ** 9).toBeCloseTo(FULL_RUN_ODDS, 12);
    expect(P_CHAPTER).toBeCloseTo(0.46416, 4);
  });

  it("a full run can complete when every roll passes", () => {
    let s: HorrorState = newHorror();
    let last = "";
    for (let i = 0; i < 9; i++) {
      const r = attempt(s, ch(i).correct, at(10 + i, 23), pass);
      if ("error" in r) throw new Error(r.error);
      s = r.state;
      last = r.outcome;
    }
    expect(last).toBe("completed");
    expect(s.completions).toBe(1);
    expect(s.chapter).toBe(0);
  });

  it("a roll above the odds fails and resets the run", () => {
    const s = { ...newHorror(), chapter: 3 };
    const r = attempt(s, ch(3).correct, at(10, 23), () => 0.99);
    expect("state" in r && r.state.chapter).toBe(0);
    expect("outcome" in r && r.outcome).toBe("unlucky");
  });

  it("a wrong choice fails without a roll", () => {
    const wrong = ch(0).choices.find((c) => c.id !== ch(0).correct)?.id ?? "";
    const r = attempt(newHorror(), wrong, at(10, 23), () => {
      throw new Error("rolled");
    });
    expect("outcome" in r && r.outcome).toBe("wrong");
  });
});

describe("horror nights", () => {
  it("opens 23:00 to 04:00 only", () => {
    expect(isNight(at(10, 22))).toBe(false);
    expect(isNight(at(10, 23))).toBe(true);
    expect(isNight(at(11, 3))).toBe(true);
    expect(isNight(at(11, 4))).toBe(false);
    expect(attempt(newHorror(), "leave", at(10, 14), pass)).toEqual({ error: "daytime" });
  });

  it("one attempt per game night, across midnight", () => {
    expect(nightKey(at(10, 23))).toBe(nightKey(at(11, 2)));
    const r = attempt(newHorror(), "leave", at(10, 23), pass);
    if (!("state" in r)) throw new Error("no state");
    expect(attempt(r.state, ch(1).correct, at(11, 2), pass)).toEqual({ error: "tonight_done" });
    expect("state" in attempt(r.state, ch(1).correct, at(11, 23), pass)).toBe(true);
  });
});
