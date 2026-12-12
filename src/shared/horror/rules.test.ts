import { describe, expect, it } from "vitest";
import { gameToReal } from "../clock";
import { normalizeEconomy } from "../economy/state";
import {
  attempt,
  FULL_RUN_ODDS,
  type HorrorState,
  isNight,
  newHorror,
  newHorrorStates,
  nightKey,
  normalizeHorror,
  pChapter,
} from "./rules";
import { STORIES, storyById } from "./stories";

const at = (day: number, hour: number) => gameToReal({ year: 2027, month: 2, day, hour, minute: 0 });
const pass = () => 0;
const story = (id: string) => storyById(id) as (typeof STORIES)[number];
const nauvi = story("nauvi");
const show = story("aakhri-show");
const ch = (s: typeof nauvi, i: number) => s.chapters[i] as (typeof nauvi.chapters)[number];

describe("horror odds", () => {
  it("nine chapter odds multiply to 0.1%", () => {
    expect(nauvi.chapters).toHaveLength(9);
    expect(pChapter(nauvi) ** 9).toBeCloseTo(FULL_RUN_ODDS, 12);
    expect(pChapter(nauvi)).toBeCloseTo(0.46416, 4);
  });

  it("Aakhri Show has four chapters whose odds multiply to 0.1%", () => {
    expect(show.chapters).toHaveLength(4);
    expect(pChapter(show)).toBeCloseTo(0.1778, 4);
    expect(pChapter(show) ** 4).toBeCloseTo(0.001, 12);
  });

  it.each(STORIES)("$id can complete with forced rolls", (s) => {
    let st: HorrorState = newHorror();
    let last = "";
    for (let i = 0; i < s.chapters.length; i++) {
      const r = attempt(st, s, ch(s, i).correct, at(10 + i, 23), pass);
      if ("error" in r) throw new Error(r.error);
      st = r.state;
      last = r.outcome;
    }
    expect(last).toBe("completed");
    expect(st.completions).toBe(1);
    expect(st.chapter).toBe(0);
  });

  it("a roll above the odds fails and resets the run", () => {
    const s = { ...newHorror(), chapter: 3 };
    const r = attempt(s, nauvi, ch(nauvi, 3).correct, at(10, 23), () => 0.99);
    expect("state" in r && r.state.chapter).toBe(0);
    expect("outcome" in r && r.outcome).toBe("unlucky");
  });

  it("a wrong choice fails without a roll", () => {
    const wrong = ch(show, 0).choices.find((c) => c.id !== ch(show, 0).correct)?.id ?? "";
    const r = attempt(newHorror(), show, wrong, at(10, 23), () => {
      throw new Error("rolled");
    });
    expect("outcome" in r && r.outcome).toBe("wrong");
  });

  it("every chapter has exactly one right choice among its options", () => {
    for (const s of STORIES) {
      for (const c of s.chapters) expect(c.choices.filter((x) => x.id === c.correct)).toHaveLength(1);
    }
  });
});

describe("horror nights", () => {
  it("opens 23:00 to 04:00 only", () => {
    expect(isNight(at(10, 22))).toBe(false);
    expect(isNight(at(10, 23))).toBe(true);
    expect(isNight(at(11, 3))).toBe(true);
    expect(isNight(at(11, 4))).toBe(false);
    expect(attempt(newHorror(), nauvi, "leave", at(10, 14), pass)).toEqual({ error: "daytime" });
  });

  it("one attempt per game night, across midnight", () => {
    expect(nightKey(at(10, 23))).toBe(nightKey(at(11, 2)));
    const r = attempt(newHorror(), nauvi, "leave", at(10, 23), pass);
    if (!("state" in r)) throw new Error("no state");
    expect(attempt(r.state, nauvi, ch(nauvi, 1).correct, at(11, 2), pass)).toEqual({ error: "tonight_done" });
    expect("state" in attempt(r.state, nauvi, ch(nauvi, 1).correct, at(11, 23), pass)).toBe(true);
  });

  it("each story has its own once-a-night limit", () => {
    const states = newHorrorStates();
    const a = attempt(states.nauvi, nauvi, ch(nauvi, 0).correct, at(10, 23), pass);
    if (!("state" in a)) throw new Error("no state");
    const mine = { ...states, nauvi: a.state };
    expect(attempt(mine.nauvi, nauvi, ch(nauvi, 1).correct, at(10, 23), pass)).toEqual({ error: "tonight_done" });
    expect("state" in attempt(mine["aakhri-show"], show, ch(show, 0).correct, at(10, 23), pass)).toBe(true);
  });
});

describe("horror state normalisation", () => {
  it("moves an old single state into the first story", () => {
    const old = { chapter: 4, lastNight: "2027-2-9", runs: 3, fails: 2, completions: 1 };
    const n = normalizeHorror(old);
    expect(n.nauvi).toEqual(old);
    expect(n["aakhri-show"]).toEqual(newHorror());
  });

  it("fills missing stories and fields with defaults", () => {
    expect(normalizeHorror(undefined)).toEqual(newHorrorStates());
    expect(normalizeHorror({ "aakhri-show": { chapter: 2 } })["aakhri-show"]).toEqual({ ...newHorror(), chapter: 2 });
  });

  it("normalizeEconomy upgrades an old doc", () => {
    const raw = { horror: { chapter: 5, completions: 1 } } as unknown as Parameters<typeof normalizeEconomy>[0];
    const e = normalizeEconomy(raw);
    expect(e.horror.nauvi.chapter).toBe(5);
    expect(e.horror["aakhri-show"].chapter).toBe(0);
  });
});
