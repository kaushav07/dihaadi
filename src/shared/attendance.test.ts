import { describe, expect, it } from "vitest";
import {
  accrueLeave,
  halfDayEnd,
  istDateKey,
  istDayStart,
  istDaysBetween,
  resolveAttendance,
  shiftOn,
  totalAttendance,
  type Workday,
  workdaysBetween,
} from "./attendance";
import { gameToReal, REAL_DAY_MS, startOfGameMonth } from "./clock";
import type { WorkSchedule } from "./schema/companies";

const general = { name: "General", start: "10:00", end: "19:00" };
const fiveDay: WorkSchedule = {
  weekOff: { kind: "fixed", days: ["sat", "sun"] },
  shifts: [general],
  shiftRotation: "none",
  breaks: [],
  wfhDays: ["fri"],
};
const sixDay: WorkSchedule = { ...fiveDay, weekOff: { kind: "fixed", days: ["sun"] }, wfhDays: [] };
const rotational: WorkSchedule = {
  weekOff: { kind: "rotational", offDaysPerWeek: 1 },
  shifts: [
    { name: "Morning", start: "07:00", end: "16:00" },
    { name: "Evening", start: "14:00", end: "23:00" },
  ],
  shiftRotation: "weekly",
  breaks: [],
  wfhDays: [],
};
const night: WorkSchedule = {
  ...fiveDay,
  weekOff: { kind: "fixed", days: ["sat"] },
  shifts: [{ name: "Night", start: "21:30", end: "06:30" }],
};

const JAN = startOfGameMonth(2027, 1);
const FEB = startOfGameMonth(2027, 2);

describe("IST real days", () => {
  it("turns the date at 18:30 UTC all year, with no daylight saving", () => {
    expect(istDateKey(Date.UTC(2027, 0, 1, 18, 29, 59, 999))).toBe("2027-01-01");
    expect(istDateKey(Date.UTC(2027, 0, 1, 18, 30))).toBe("2027-01-02");
    expect(istDayStart("2027-01-02")).toBe(Date.UTC(2027, 0, 1, 18, 30));
    expect(istDayStart("2027-07-15")).toBe(Date.UTC(2027, 6, 14, 18, 30));
    expect(istDateKey(istDayStart("2027-03-28"))).toBe("2027-03-28");
  });

  it("counts real days between dates", () => {
    expect(istDaysBetween("2027-01-01", "2027-01-04")).toBe(3);
    expect(istDaysBetween("2027-01-04", "2027-01-01")).toBe(0);
  });
});

describe("workdaysBetween", () => {
  it("gives 19 workdays in January 2027 on a 5-day week (New Year's Day and Republic Day are holidays)", () => {
    const days = workdaysBetween(fiveDay, JAN, FEB, 0);
    expect(days).toHaveLength(19);
    expect(days[0]).toMatchObject({ date: "2027-01-04", month: "2027-01", shift: "General", wfh: false });
    expect(days[4]).toMatchObject({ date: "2027-01-08", wfh: true });
    expect(days.some((d) => d.date === "2027-01-26")).toBe(false);
    expect(days.every((d) => d.startsAt >= JAN && d.startsAt < FEB)).toBe(true);
  });

  it("gives 24 workdays in January 2027 on a 6-day week", () => {
    expect(workdaysBetween(sixDay, JAN, FEB, 0)).toHaveLength(24);
  });

  it("only counts shifts that start inside the window", () => {
    const tenAm = gameToReal({ year: 2027, month: 1, day: 4, hour: 10, minute: 0 });
    expect(workdaysBetween(fiveDay, tenAm, tenAm + 1, 0).map((d) => d.date)).toEqual(["2027-01-04"]);
    expect(workdaysBetween(fiveDay, tenAm + 1, tenAm + 2, 0)).toEqual([]);
    expect(workdaysBetween(fiveDay, FEB, JAN, 0)).toEqual([]);
  });

  it("gives one rotating day off a week and rotates shifts weekly", () => {
    // 2027-02-01 is a Monday; take four whole weeks (no festivals in them).
    const from = gameToReal({ year: 2027, month: 2, day: 1, hour: 0, minute: 0 });
    const to = gameToReal({ year: 2027, month: 3, day: 1, hour: 0, minute: 0 });
    for (const seed of [0, 3, 6]) {
      const days = workdaysBetween(rotational, from, to, seed);
      expect(days).toHaveLength(24);
      const offs: number[] = [];
      for (let d = 1; d <= 28; d++) {
        if (!shiftOn(rotational, { year: 2027, month: 2, day: d }, seed)) offs.push(d);
      }
      expect(offs).toHaveLength(4);
      // The off day moves one weekday later each week.
      const weekdayIndex = offs.map((d) => (d - 1) % 7);
      const firstOff = weekdayIndex[0] as number;
      expect(weekdayIndex).toEqual([0, 1, 2, 3].map((i) => (firstOff + i) % 7));
      const shifts = new Set(days.map((d) => d.shift));
      expect(shifts).toEqual(new Set(["Morning", "Evening"]));
    }
  });

  it("gives everyone festival holidays off and closes early on half-days", () => {
    expect(shiftOn(sixDay, { year: 2027, month: 1, day: 26 }, 0)).toBeNull();
    expect(shiftOn(rotational, { year: 2027, month: 10, day: 29 }, 3)).toBeNull();
    // Karva Chauth 2027 is a Monday.
    const karvaChauth = shiftOn(fiveDay, { year: 2027, month: 10, day: 18 }, 0);
    const ordinary = shiftOn(fiveDay, { year: 2027, month: 10, day: 25 }, 0);
    expect(karvaChauth?.start).toBe(ordinary?.start);
    expect(karvaChauth?.end).toBe(halfDayEnd(ordinary?.start ?? "", ordinary?.end ?? ""));
    expect(karvaChauth?.end).not.toBe(ordinary?.end);
  });

  it("works out half-day ends, night shifts too", () => {
    expect(halfDayEnd("09:00", "18:00")).toBe("13:30");
    expect(halfDayEnd("22:00", "06:00")).toBe("02:00");
  });

  it("puts a night shift on the real day it starts, across IST midnight", () => {
    const days = workdaysBetween(night, JAN, FEB, 0);
    // IST midnight falls inside this real day, so one night shift is the first on the next real day.
    const midnight = istDayStart(istDateKey(JAN + REAL_DAY_MS - 1));
    expect(midnight).toBeGreaterThan(JAN);
    const idx = days.findIndex((d) => d.startsAt >= midnight);
    expect(idx).toBeGreaterThan(0);
    expect(days[idx - 1]?.realDay).toBe(istDateKey(midnight - 1));
    expect(days[idx]?.realDay).toBe(istDateKey(midnight));
    expect(days[idx]?.realDay).not.toBe(days[idx - 1]?.realDay);
    for (const d of days) expect(d.realDay).toBe(istDateKey(d.startsAt));
  });
});

function day(realDay: string, month = "2027-01"): Workday {
  return { date: `${month}-01`, month, shift: "General", startsAt: 0, realDay, wfh: false };
}

describe("resolveAttendance", () => {
  it("marks Check-in days present and keeps the Leave Balance", () => {
    const r = resolveAttendance([day("2027-01-01"), day("2027-01-01")], new Set(["2027-01-01"]), {
      casual: 1,
      sick: 1,
      earned: 1,
    });
    expect(r.days.map((d) => d.outcome)).toEqual(["present", "present"]);
    expect(r.balance).toEqual({ casual: 1, sick: 1, earned: 1 });
  });

  it("uses casual, then earned, then sick leave, then goes unpaid", () => {
    const r = resolveAttendance(
      Array.from({ length: 6 }, () => day("2027-01-02")),
      new Set(),
      {
        casual: 2,
        sick: 1,
        earned: 1,
      },
    );
    expect(r.days.map((d) => d.outcome)).toEqual(["casual", "casual", "earned", "sick", "unpaid", "unpaid"]);
    expect(r.balance).toEqual({ casual: 0, sick: 0, earned: 0 });
    expect(r.months).toEqual([{ month: "2027-01", present: 0, casual: 2, sick: 1, earned: 1, unpaid: 2 }]);
  });

  it("sums per game month", () => {
    const r = resolveAttendance(
      [day("2027-01-01"), day("2027-01-02"), day("2027-01-02", "2027-02")],
      new Set(["2027-01-01"]),
      { casual: 0, sick: 0, earned: 0 },
    );
    expect(r.months.map((m) => [m.month, m.present, m.unpaid])).toEqual([
      ["2027-01", 1, 1],
      ["2027-02", 0, 1],
    ]);
    expect(totalAttendance(r.months)).toEqual({ present: 1, casual: 0, sick: 0, earned: 0, unpaid: 2 });
  });
});

describe("leave accrual", () => {
  const grant = { casual: 7, sick: 7, earned: 15 };

  it("resets casual and sick and carries earned forward up to two years", () => {
    expect(accrueLeave({ casual: 2, sick: 0, earned: 10 }, grant)).toEqual({ casual: 7, sick: 7, earned: 25 });
    expect(accrueLeave({ casual: 0, sick: 0, earned: 28 }, grant)).toEqual({ casual: 7, sick: 7, earned: 30 });
  });

  it("accrues on the first workday of a new game year", () => {
    const days = [
      { ...day("2027-01-02", "2027-12"), date: "2027-12-31" },
      { ...day("2027-01-02", "2028-01"), date: "2028-01-03" },
    ];
    const r = resolveAttendance(days, new Set(), { casual: 1, sick: 0, earned: 0 }, { grant, year: 2027 });
    expect(r.days.map((d) => d.outcome)).toEqual(["casual", "casual"]);
    expect(r.balance).toEqual({ casual: 6, sick: 7, earned: 15 });
    expect(r.leaveYear).toBe(2028);
  });
});
