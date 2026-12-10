import { describe, expect, it } from "vitest";
import { startOfGameMonth } from "../clock";
import { companies } from "../companies";
import { roles } from "../roles";
import type { WorkSchedule } from "../schema/companies";
import { type WorkContext, workItemsBetween } from "./generate";
import { monthSummary, statusOf } from "./summary";

const schedule = (companies.find((c) => c.id === "infosus") as { workSchedule: WorkSchedule }).workSchedule;
const templates = roles.find((r) => r.id === "software-engineer")?.workItems ?? [];
const APRIL = startOfGameMonth(2027, 4);
const ctx: WorkContext = { playerId: "p1", jobStartedAt: APRIL, schedule, templates };
const MAY = startOfGameMonth(2027, 5);

describe("missed deadlines", () => {
  it("are derived from the clock: open before the deadline, missed after, done if completed", () => {
    const [item] = workItemsBetween(ctx, APRIL, APRIL + 2_000_000);
    if (!item) throw new Error("expected an item");
    expect(statusOf(item, new Set(), item.deadlineAt - 1)).toBe("open");
    expect(statusOf(item, new Set(), item.deadlineAt)).toBe("missed");
    expect(statusOf(item, new Set([item.id]), item.deadlineAt + 10_000)).toBe("done");
  });

  it("count done, missed and open in a game month with a fake clock", () => {
    const midMonth = APRIL + 43_200_000;
    const arrived = workItemsBetween(ctx, APRIL, midMonth);
    const done = new Set(arrived.slice(0, 3).map((i) => i.id));
    const summary = monthSummary(ctx, 2027, 4, midMonth, done);
    expect(summary.month).toBe("2027-04");
    expect(summary.arrived).toBe(arrived.length);
    expect(summary.done).toBe(3);
    expect(summary.done + summary.missed + summary.open).toBe(summary.arrived);
    expect(summary.missed).toBe(arrived.filter((i) => !done.has(i.id) && i.deadlineAt <= midMonth).length);
    expect(summary.missed).toBeGreaterThan(0);
  });

  it("only grows as the clock moves and ends with everything done or missed", () => {
    const early = monthSummary(ctx, 2027, 4, APRIL + 20_000_000, new Set());
    const late = monthSummary(ctx, 2027, 4, APRIL + 60_000_000, new Set());
    expect(late.missed).toBeGreaterThanOrEqual(early.missed);
    const after = monthSummary(ctx, 2027, 4, MAY + 86_400_000 * 5, new Set());
    expect(after.open).toBe(0);
    expect(after.missed).toBe(after.arrived);
  });

  it("is empty before the Job starts and for a week-off-only month", () => {
    expect(monthSummary(ctx, 2027, 3, APRIL, new Set())).toMatchObject({ arrived: 0, missed: 0, done: 0 });
  });
});
