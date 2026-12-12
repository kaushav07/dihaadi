import { describe, expect, it } from "vitest";
import { rosterSeed, shiftOn } from "../attendance";
import { addGameMinutes, MS_PER_GAME_HOUR, realToGame, startOfGameDay, startOfGameMonth } from "../clock";
import { companies } from "../companies";
import { roles } from "../roles";
import type { WorkSchedule } from "../schema/companies";
import {
  findWorkItem,
  ITEMS_PER_DAY,
  URGENCY_WEIGHTS,
  type WorkContext,
  workItemsBetween,
  workItemsForDay,
} from "./generate";
import { dateKey, isWeekOff, isWithinWorkingHours, shiftDate, weekdayName, workWindow } from "./schedule";

const schedule = (companies.find((c) => c.id === "infosus") as { workSchedule: WorkSchedule }).workSchedule;
const templates = roles.find((r) => r.id === "software-engineer")?.workItems ?? [];
const JOB_START = startOfGameMonth(2027, 4);
const ctx: WorkContext = { playerId: "p1", jobStartedAt: JOB_START, schedule, templates };

describe("workItemsForDay", () => {
  it("is deterministic for the same player, job and day", () => {
    const day = { year: 2027, month: 4, day: 7 };
    expect(workItemsForDay(ctx, day)).toEqual(workItemsForDay(ctx, day));
  });

  it("differs between players and between days", () => {
    const day = { year: 2027, month: 4, day: 7 };
    const mine = workItemsForDay(ctx, day).map((i) => i.templateId);
    const other = Array.from({ length: 10 }, (_, n) =>
      workItemsForDay({ ...ctx, playerId: `q${n}` }, day)
        .map((i) => i.templateId)
        .join(),
    );
    expect(new Set([...other, mine.join()]).size).toBeGreaterThan(3);
  });

  it("hands over between the minimum and maximum items, inside the shift, deadline after arrival", () => {
    for (let day = 1; day <= 30; day++) {
      const date = { year: 2027, month: 4, day };
      const items = workItemsForDay(ctx, date);
      if (isWeekOff(schedule, date)) continue;
      expect(items.length).toBeGreaterThanOrEqual(ITEMS_PER_DAY.min);
      expect(items.length).toBeLessThanOrEqual(ITEMS_PER_DAY.max);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
      for (const item of items) {
        const at = realToGame(item.arrivesAt);
        expect(at.day).toBe(day);
        expect(at.hour).toBeGreaterThanOrEqual(9);
        expect(at.hour).toBeLessThan(18);
        expect(item.deadlineAt).toBeGreaterThan(item.arrivesAt);
      }
    }
  });

  it("brings no items on week-offs", () => {
    let sundays = 0;
    for (let day = 1; day <= 30; day++) {
      const date = { year: 2027, month: 4, day };
      if (weekdayName(date) === "sun") {
        sundays++;
        expect(workItemsForDay(ctx, date)).toEqual([]);
      }
    }
    expect(sundays).toBeGreaterThan(3);
  });

  it("picks Urgency by weight, so critical is rarer than low", () => {
    const counts = { low: 0, medium: 0, high: 0, critical: 0 };
    for (let n = 0; n < 150; n++) {
      for (let day = 1; day <= 6; day++) {
        for (const item of workItemsForDay({ ...ctx, playerId: `p${n}` }, { year: 2027, month: 4, day })) {
          counts[item.urgency]++;
        }
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const weightTotal = Object.values(URGENCY_WEIGHTS).reduce((a, b) => a + b, 0);
    for (const u of ["low", "medium", "high", "critical"] as const) {
      expect(counts[u] / total).toBeCloseTo(URGENCY_WEIGHTS[u] / weightTotal, 1);
    }
    expect(counts.critical).toBeLessThan(counts.low);
  });

  it("sets the deadline from the template's base deadline in game time", () => {
    const [item] = workItemsForDay(ctx, { year: 2027, month: 4, day: 7 });
    const template = templates.find((t) => t.id === item?.templateId);
    if (!item || !template) throw new Error("expected an item");
    const hoursLater = realToGame(item.deadlineAt);
    const arrived = realToGame(item.arrivesAt);
    const gameMinutes = (t: typeof arrived) => t.day * 1440 + t.hour * 60 + t.minute;
    expect(gameMinutes(hoursLater) - gameMinutes(arrived)).toBe(template.baseDeadlineHours * 60);
  });
});

describe("workItemsBetween and findWorkItem", () => {
  it("lists only what has arrived, oldest first, and never before the Job started", () => {
    const now = startOfGameDay(2027, 4, 9) + 10_000_000;
    const items = workItemsBetween(ctx, JOB_START - 10 ** 9, now);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.arrivesAt).toBeLessThanOrEqual(now);
      expect(item.arrivesAt).toBeGreaterThanOrEqual(JOB_START);
    }
    expect(items.map((i) => i.arrivesAt)).toEqual([...items.map((i) => i.arrivesAt)].sort((a, b) => a - b));
  });

  it("finds an arrived item by id and rejects unknown, future and other-job ids", () => {
    const now = startOfGameDay(2027, 4, 9) + 10_000_000;
    const [item] = workItemsBetween(ctx, JOB_START, now);
    if (!item) throw new Error("expected an item");
    expect(findWorkItem(ctx, item.id, now)).toEqual(item);
    expect(findWorkItem(ctx, item.id, item.arrivesAt - 1)).toBeNull();
    expect(findWorkItem(ctx, "2027-04-02.99.zzz", now)).toBeNull();
    expect(findWorkItem(ctx, "nonsense", now)).toBeNull();
    expect(findWorkItem(ctx, "2027-02-31.0.abc", now)).toBeNull();
    expect(findWorkItem({ ...ctx, jobStartedAt: JOB_START + 1 }, item.id, now)).toBeNull();
  });
});

describe("the first day", () => {
  it("always hands something to a Player who joins mid-shift, never past the shift", () => {
    let extra = 0;
    for (let day = 5; day <= 12; day++) {
      const date = { year: 2027, month: 4, day };
      if (isWeekOff(schedule, date)) continue;
      for (let h = 9.5; h < 17; h += 0.5) {
        const joined = addGameMinutes(startOfGameDay(2027, 4, day), h * 60);
        const late = { ...ctx, jobStartedAt: joined };
        const items = workItemsBetween(late, joined, startOfGameDay(2027, 4, day + 1) - 1);
        expect(items.length, `${day} ${h}`).toBeGreaterThan(0);
        for (const item of items) {
          expect(realToGame(item.arrivesAt).hour).toBeLessThan(18);
          expect(findWorkItem(late, item.id, item.arrivesAt)).toEqual(item);
        }
        if (workItemsForDay(late, date).length > ITEMS_PER_DAY.max || items.length === 1) extra++;
      }
    }
    expect(extra).toBeGreaterThan(0);
  });

  it("adds nothing when joining before the shift or after its last hour", () => {
    for (let day = 5; day <= 12; day++) {
      const date = { year: 2027, month: 4, day };
      if (isWeekOff(schedule, date)) continue;
      const morning = { ...ctx, jobStartedAt: addGameMinutes(startOfGameDay(2027, 4, day), 60) };
      expect(workItemsForDay(morning, date).length).toBeLessThanOrEqual(ITEMS_PER_DAY.max);
      const evening = { ...ctx, jobStartedAt: addGameMinutes(startOfGameDay(2027, 4, day), 17.5 * 60) };
      expect(workItemsBetween(evening, evening.jobStartedAt, startOfGameDay(2027, 4, day + 1) - 1)).toEqual([]);
    }
  });
});

describe("schedule helpers", () => {
  it("knows week-offs, shifts and working hours", () => {
    const sunday = { year: 2027, month: 4, day: 4 };
    expect(weekdayName(sunday)).toBe("sun");
    expect(workWindow(schedule, sunday)).toBeNull();
    expect(workWindow(schedule, shiftDate(sunday, 1))).toEqual({ start: 540, end: 1080 });
    const monday = shiftDate(sunday, 1);
    const at = (h: number) => startOfGameDay(monday.year, monday.month, monday.day) + (h * MS_PER_GAME_HOUR) / 30;
    expect(isWithinWorkingHours(schedule, at(10))).toBe(true);
    expect(isWithinWorkingHours(schedule, at(20))).toBe(false);
    expect(dateKey(monday)).toBe("2027-04-05");
  });

  it("handles night shifts that run past midnight and rotational off days", () => {
    const night: WorkSchedule = {
      weekOff: { kind: "rotational", offDaysPerWeek: 2 },
      shifts: [
        { name: "Night", start: "22:00", end: "06:00" },
        { name: "Day", start: "09:00", end: "17:00" },
      ],
      shiftRotation: "weekly",
      breaks: [],
      wfhDays: [],
    };
    // Two Monday-to-Sunday weeks (5 to 18 April 2027): each has exactly offDaysPerWeek days off.
    let offDays = 0;
    for (let d = 5; d <= 18; d++) if (isWeekOff(night, { year: 2027, month: 4, day: d })) offDays++;
    expect(offDays).toBe(4);
    const windows = new Set<string>();
    for (let d = 5; d <= 18; d++) {
      const w = workWindow(night, { year: 2027, month: 4, day: d });
      if (w) windows.add(`${w.start}-${w.end}`);
    }
    expect(windows).toEqual(new Set(["1320-1800", "540-1020"]));
  });
});

describe("Work Items and Attendance agree on workdays", () => {
  it("hands over items exactly on the days Attendance counts as workdays", () => {
    const rotational: WorkSchedule = { ...schedule, weekOff: { kind: "rotational", offDaysPerWeek: 2 } };
    for (const playerId of ["p1", "p2", "p3"]) {
      const c: WorkContext = { ...ctx, playerId, schedule: rotational };
      for (let day = 1; day <= 30; day++) {
        const date = { year: 2027, month: 4, day };
        const working = shiftOn(rotational, date, rosterSeed(playerId)) !== null;
        expect(workItemsForDay(c, date).length > 0).toBe(working);
      }
    }
  });
});
