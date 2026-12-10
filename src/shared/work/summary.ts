import { startOfGameMonth } from "../clock";
import { gameMonthKey } from "../jobs/game-time";
import { type WorkContext, type WorkItem, workItemsBetween } from "./generate";

export type WorkStatus = "open" | "done" | "missed";

/** A Work Item is done if the Player finished it, missed once its deadline passes undone, otherwise open. */
export function statusOf(item: WorkItem, done: ReadonlySet<string>, nowMs: number): WorkStatus {
  if (done.has(item.id)) return "done";
  return item.deadlineAt <= nowMs ? "missed" : "open";
}

export type MonthSummary = { month: string; arrived: number; done: number; missed: number; open: number };

/**
 * Work done and missed in a game month, worked out from generation and the Player's completion rows, so
 * nothing needs writing when a deadline passes. Appraisals read this too (ADR 0005: derive lazily, no cron).
 */
export function monthSummary(
  ctx: WorkContext,
  year: number,
  month: number,
  nowMs: number,
  done: ReadonlySet<string>,
): MonthSummary {
  const start = startOfGameMonth(year, month);
  const end = startOfGameMonth(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1) - 1;
  const counts = { done: 0, missed: 0, open: 0 };
  const items = workItemsBetween(ctx, start, Math.min(end, nowMs));
  for (const item of items) counts[statusOf(item, done, nowMs)]++;
  return { month: gameMonthKey({ year, month }), arrived: items.length, ...counts };
}
