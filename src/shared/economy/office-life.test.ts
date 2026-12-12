import { describe, expect, it } from "vitest";
import { gameToReal } from "../clock";
import { companies } from "../companies";
import {
  answerEvent,
  answerLunch,
  appraisalDrama,
  appraisalNudge,
  appraisalSeason,
  driftManager,
  giveSanta,
  lunchInviteOn,
  MANAGER_START,
  managerLabel,
  newOfficeLife,
  officeEventOn,
  punchIn,
  RESTAURANTS,
  SANTA_BUDGET,
  santaOptions,
  shiftNow,
  weekOf,
  wfhAllowance,
  workFromHome,
  workMood,
  writeSelfReview,
} from "./office-life";

const infosus = companies.find((c) => c.id === "infosus");
const macrosoft = companies.find((c) => c.id === "macrosoft");
const toggle = companies.find((c) => c.id === "toggle");
if (!infosus || !macrosoft || !toggle) throw new Error("companies missing");
// Tuesday 2027-03-09, Infosus's 09:00-18:00 shift.
const at = (hour: number, minute = 0, day = 9) => gameToReal({ year: 2027, month: 3, day, hour, minute });

describe("the manager's mood", () => {
  it("starts warm and reads as a chip", () => {
    expect(newOfficeLife().managerMood).toBe(MANAGER_START);
    expect(managerLabel(85).label).toBe("Khush");
    expect(managerLabel(10).label).toBe("Gussa");
  });

  it("drifts back toward normal once a game month", () => {
    const o = { ...newOfficeLife(), managerMood: 95, driftMonth: "2027-02" };
    const drifted = driftManager(o, "2027-03");
    expect(drifted.managerMood).toBe(87);
    expect(driftManager(drifted, "2027-03")).toBe(drifted);
  });

  it("counts missed Work Items against it and good ones for it, capped", () => {
    expect(workMood(2, [80, 90, 40])).toBe(-2);
    expect(workMood(20, [])).toBe(-10);
    expect(workMood(0, Array(20).fill(99))).toBe(6);
  });
});

describe("punching in", () => {
  const seed = 0;

  it("finds the shift open from two hours before until it ends", () => {
    expect(shiftNow(infosus.workSchedule, seed, at(6, 30))).toBeNull();
    expect(shiftNow(infosus.workSchedule, seed, at(7, 30))?.date).toBe("2027-03-09");
    expect(shiftNow(infosus.workSchedule, seed, at(18, 30))).toBeNull();
    // Sunday is Infosus's week-off.
    expect(shiftNow(infosus.workSchedule, seed, at(10, 0, 14))).toBeNull();
  });

  it("finds a night shift that started yesterday", () => {
    // Macrosoft's 21:30-06:30: at 02:00 on Wednesday it is Tuesday's shift.
    expect(shiftNow(macrosoft.workSchedule, seed, at(2, 0, 10))?.date).toBe("2027-03-09");
  });

  it("is on time up to an hour in, late after, and once a day", () => {
    const shift = shiftNow(infosus.workSchedule, seed, at(9, 0));
    if (!shift) throw new Error("no shift");
    const onTime = punchIn(newOfficeLife(), shift, at(9, 55));
    if ("error" in onTime) throw new Error(onTime.error);
    expect(onTime.kind).toBe("on-time");
    expect(onTime.office.managerMood).toBe(MANAGER_START + 1);
    expect(onTime.office.streak).toBe(1);
    expect(punchIn(onTime.office, shift, at(10, 0))).toEqual({ error: "already_punched" });
    const late = punchIn({ ...newOfficeLife(), streak: 3 }, shift, at(10, 5));
    if ("error" in late) throw new Error(late.error);
    expect(late.kind).toBe("late");
    expect(late.office.streak).toBe(0);
    expect(late.office.managerMood).toBe(MANAGER_START - 4);
  });

  it("rewards every fifth on-time day in a row", () => {
    const shift = { date: "2027-03-09", startsAt: at(9), lateAt: at(10), endsAt: at(18) };
    const r = punchIn({ ...newOfficeLife(), streak: 4 }, shift, at(9));
    if ("error" in r) throw new Error(r.error);
    expect(r.office.managerMood).toBe(MANAGER_START + 4);
    expect(r.line).toContain("5 days running");
  });

  it("keeps only the last two weeks of punches", () => {
    let o = newOfficeLife();
    for (let d = 1; d <= 20; d++) {
      const date = `2027-03-${String(d).padStart(2, "0")}`;
      const r = punchIn(o, { date, startsAt: 0, lateAt: 1, endsAt: 2 }, 0);
      if ("error" in r) throw new Error(r.error);
      o = r.office;
    }
    expect(Object.keys(o.punches)).toHaveLength(14);
    expect(o.punches["2027-03-20"]).toBe("on-time");
  });
});

describe("work from home", () => {
  it("allows the policy's days, at least one and at most two", () => {
    expect(wfhAllowance(infosus.workSchedule)).toBe(1);
    expect(wfhAllowance(toggle.workSchedule)).toBe(2);
  });

  it("costs the manager's mood only past the allowance, and keeps the streak", () => {
    const shift = (day: number) => ({
      date: `2027-03-${String(day).padStart(2, "0")}`,
      startsAt: 0,
      lateAt: 1,
      endsAt: 2,
    });
    const first = workFromHome({ ...newOfficeLife(), streak: 2 }, shift(8), 1);
    if ("error" in first) throw new Error(first.error);
    expect(first.over).toBe(false);
    expect(first.office.managerMood).toBe(MANAGER_START);
    expect(first.office.streak).toBe(2);
    const second = workFromHome(first.office, shift(9), 1);
    if ("error" in second) throw new Error(second.error);
    expect(second.over).toBe(true);
    expect(second.office.managerMood).toBe(MANAGER_START - 3);
    // A new week, a new allowance.
    const next = workFromHome(second.office, shift(15), 1);
    if ("error" in next) throw new Error(next.error);
    expect(next.over).toBe(false);
    expect(weekOf("2027-03-14")).toBe("2027-03-08");
  });
});

describe("appraisal season", () => {
  it("opens the self-review in March and the letters in April", () => {
    expect(appraisalSeason(3)).toBe("self-review");
    expect(appraisalSeason(4)).toBe("letters");
    expect(appraisalSeason(7)).toBeNull();
    expect(writeSelfReview(newOfficeLife(), 2027, 5, 4)).toEqual({ error: "not_appraisal_season" });
    const written = writeSelfReview(newOfficeLife(), 2027, 3, 4);
    if ("error" in written) throw new Error(written.error);
    expect(written.selfReview).toEqual({ year: 2027, rating: 4 });
    expect(writeSelfReview(written, 2027, 3, 5)).toEqual({ error: "already_reviewed" });
  });

  it("lets the manager's mood move the score, and a skipped self-review cost a little", () => {
    const reviewed = { ...newOfficeLife(), selfReview: { year: 2027, rating: 4 as const } };
    expect(appraisalNudge({ ...reviewed, managerMood: 90 }, 2027)).toBe(8);
    expect(appraisalNudge({ ...reviewed, managerMood: 10 }, 2027)).toBe(-8);
    expect(appraisalNudge({ ...reviewed, managerMood: 50 }, 2027)).toBe(0);
    expect(appraisalNudge({ ...newOfficeLife(), managerMood: 50 }, 2027)).toBe(-3);
  });

  it("writes a drama line that fits the self-review", () => {
    expect(appraisalDrama(5, 3, 0.08, "s")).toContain("Bell curve");
    expect(appraisalDrama(3, 4, 0.11, "s")).toContain("11%");
    expect(appraisalDrama(null, 3, 0.08, "s")).toContain("skipped the self-review");
    expect(appraisalDrama(4, 4, 0.11, "s")).toBe(appraisalDrama(4, 4, 0.11, "s"));
  });
});

describe("team lunch", () => {
  it("is invited on some Fridays only, the same for the same Player and day", () => {
    let fridays = 0;
    for (const day of [5, 12, 19, 26]) if (lunchInviteOn("p1", `2027-03-${day}`, "glass")) fridays++;
    expect(fridays).toBeGreaterThan(0);
    for (const day of [8, 9, 10, 11])
      expect(lunchInviteOn("p1", `2027-03-${String(day).padStart(2, "0")}`, "glass")).toBeNull();
    expect(lunchInviteOn("p1", "2027-03-05", "heritage")).toEqual(lunchInviteOn("p1", "2027-03-05", "heritage"));
  });

  it("costs your share and lifts everyone's mood; skipping costs a little goodwill; once a week", () => {
    const place = RESTAURANTS.itpark[0];
    if (!place) throw new Error("no restaurant");
    const went = answerLunch(newOfficeLife(), "2027-03-05", place, true);
    if ("error" in went) throw new Error(went.error);
    expect(went.cost).toBe(place.share);
    expect(went.mood).toBeGreaterThan(0);
    expect(went.office.managerMood).toBe(MANAGER_START + 4);
    expect(answerLunch(went.office, "2027-03-05", place, false)).toEqual({ error: "already_answered" });
    const skipped = answerLunch(newOfficeLife(), "2027-03-05", place, false);
    if ("error" in skipped) throw new Error(skipped.error);
    expect(skipped.cost).toBe(0);
    expect(skipped.office.managerMood).toBe(MANAGER_START - 1);
  });
});

describe("Secret Santa", () => {
  it("offers shop goods within the budget", () => {
    const options = santaOptions();
    expect(options.length).toBeGreaterThan(5);
    for (const o of options) expect(o.price).toBeLessThanOrEqual(SANTA_BUDGET);
  });

  it("is a December thing, once a year, and you get something funny back", () => {
    const gift = santaOptions().at(-1);
    if (!gift) throw new Error("no gift");
    expect(giveSanta(newOfficeLife(), "p1", 2027, 11, gift.id)).toEqual({ error: "not_santa_season" });
    expect(giveSanta(newOfficeLife(), "p1", 2027, 12, "luxury-tote")).toEqual({ error: "not_a_gift" });
    const given = giveSanta(newOfficeLife(), "p1", 2027, 12, gift.id);
    if ("error" in given) throw new Error(given.error);
    expect(given.cost).toBe(gift.price);
    expect(given.got.length).toBeGreaterThan(5);
    expect(given.office.managerMood).toBe(MANAGER_START + 3);
    expect(giveSanta(given.office, "p1", 2027, 12, gift.id)).toEqual({ error: "already_gifted" });
  });
});

describe("office events", () => {
  it("throws the Diwali party in the week before Diwali", () => {
    // Diwali 2027 begins (Dhanteras) on 27 October in the game's calendar.
    const days = Array.from({ length: 31 }, (_, i) => `2027-10-${String(i + 1).padStart(2, "0")}`);
    const party = days.filter((d) => officeEventOn("p1", d)?.id === "diwali");
    expect(party.length).toBeGreaterThan(0);
    expect(party.length).toBeLessThanOrEqual(6);
  });

  it("brings the odd birthday cake and fire drill, seeded per Player and day", () => {
    const kinds = new Set<string>();
    for (let d = 1; d <= 28; d++)
      for (const p of ["p1", "p2", "p3"]) {
        const e = officeEventOn(p, `2027-02-${String(d).padStart(2, "0")}`);
        if (e) kinds.add(e.id);
      }
    expect(kinds).toEqual(new Set(["birthday", "fire-drill"]));
  });

  it("is answered once, with a choice that moves the manager", () => {
    const e = officeEventOn("p1", "2027-10-25") ?? officeEventOn("p1", "2027-10-26");
    if (!e) throw new Error("no event");
    const r = answerEvent(newOfficeLife(), "2027-10-25", e, e.choices[0]?.id ?? "");
    if ("error" in r) throw new Error(r.error);
    expect(r.office.managerMood).toBe(MANAGER_START + (e.choices[0]?.manager ?? 0));
    expect(answerEvent(r.office, "2027-10-25", e, e.choices[0]?.id ?? "")).toEqual({ error: "already_answered" });
    expect(answerEvent(newOfficeLife(), "2027-10-25", e, "nope")).toEqual({ error: "unknown_choice" });
  });
});
