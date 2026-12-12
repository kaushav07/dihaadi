import type { FriendId } from "./friends";
import { inHours } from "./friends";
import { PLAN_TEMPLATES, type PlanTemplate } from "./plan-data";

export { PLAN_TEMPLATES, type PlanTemplate };

/**
 * Weekend plans: a friend asks on the phone ("Hauz Khas chalein?"), the Player accepts, and turning
 * up at that place on that day in that window, where the friend is waiting, plays the outing: a
 * short scene, the bill split UPI-style, a mood lift, energy and a big Friendship gain. Saying no
 * (or backing out) costs a little Friendship. Two plans are on offer each weekend, picked from
 * data/social/weekend-plans.json by the week, from friends the Player already knows (level 1+).
 */

/** Where the Player stands with one weekend's plan. */
export type PlanStatus = "none" | "accepted" | "done" | "skipped";

/** Friendship lost for saying no to a plan, and for backing out of one already accepted. */
export const SKIP_POINTS = 2;
export const BAIL_POINTS = 4;

/** The Friendship points a skip costs: more once the friend was counting on the Player. */
export function skipPenalty(status: PlanStatus): number | null {
  if (status === "none") return SKIP_POINTS;
  if (status === "accepted") return BAIL_POINTS;
  return null;
}

/** What the friend says to a skip: a no before saying yes, and backing out after. */
export const SKIP_REPLY = {
  none: "Koi na! Agli baar pakka. Main photo bhejta rahunga, jalte rehna.",
  accepted: "Arey yaar... theek hai. Agli baar bail mat karna, haan?",
} as const;

/** What the Player sends when they skip. */
export const SKIP_MESSAGE = "Sorry yaar, is baar nahi ho payega.";

/**
 * Splitting a bill UPI-style: `ways` people, the Player's share rounded up to the rupee (nobody
 * sends paise), and what the payer is left covering.
 */
export function splitBill(total: number, ways = 2): { total: number; share: number; payerCovers: number } {
  const share = Math.ceil(total / ways);
  return { total, share, payerCovers: total - share * (ways - 1) };
}

/** The bill's total, in rupees. */
export function billTotal(plan: Pick<PlanTemplate, "bill">): number {
  return plan.bill.items.reduce((n, i) => n + i.price, 0);
}

/** The Player's share of an outing's bill, sent to the friend who paid. */
export function outingShare(plan: Pick<PlanTemplate, "bill">): number {
  return splitBill(billTotal(plan)).share;
}

const byId = new Map(PLAN_TEMPLATES.map((p) => [p.id, p]));

export function planTemplate(id: string): PlanTemplate | undefined {
  return byId.get(id);
}

type Ymd = { year: number; month: number; day: number };

function utc(t: Ymd): Date {
  return new Date(Date.UTC(t.year, t.month - 1, t.day));
}

function ymd(d: Date): Ymd {
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function dayKeyOf(t: Ymd): string {
  return `${t.year}-${t.month}-${t.day}`;
}

/** The Saturday of the weekend ahead (or the one on now, on a Saturday or Sunday). */
export function weekendOf(t: Ymd): Ymd {
  const d = utc(t);
  const wd = d.getUTCDay();
  const delta = wd === 0 ? -1 : 6 - wd;
  d.setUTCDate(d.getUTCDate() + delta);
  return ymd(d);
}

/** A plan for one weekend: `<template>@<saturday day key>`. */
export type Plan = PlanTemplate & { planId: string; date: Ymd; dateKey: string };

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The plans on offer for the weekend ahead of `t`: two, from friends at level 1 or more, picked by
 * the weekend so they change each week and are the same for everyone looking that week.
 */
export function plansFor(t: Ymd, levels: Partial<Record<FriendId, number>>): Plan[] {
  const sat = weekendOf(t);
  const satKey = dayKeyOf(sat);
  const open = PLAN_TEMPLATES.filter((p) => (levels[p.friend] ?? 0) >= 1);
  const start = open.length === 0 ? 0 : hash(satKey) % open.length;
  const picked: PlanTemplate[] = [];
  for (let i = 0; i < open.length && picked.length < 2; i++) {
    const p = open[(start + i) % open.length] as PlanTemplate;
    if (!picked.some((q) => q.friend === p.friend)) picked.push(p);
  }
  return picked.map((p) => planOn(p, sat));
}

function planOn(p: PlanTemplate, sat: Ymd): Plan {
  const d = utc(sat);
  if (p.weekday === 0) d.setUTCDate(d.getUTCDate() + 1);
  const date = ymd(d);
  return { ...p, planId: `${p.id}@${dayKeyOf(sat)}`, date, dateKey: dayKeyOf(date) };
}

/** A plan from its id, `<template>@<saturday day key>`, or undefined if the id is not one. */
export function planById(planId: string): Plan | undefined {
  const [id, sat] = planId.split("@");
  const p = id ? planTemplate(id) : undefined;
  const parts = sat?.split("-").map(Number);
  if (!p || !parts || parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return undefined;
  const [year, month, day] = parts as [number, number, number];
  const date = utc({ year, month, day });
  if (date.getUTCDay() !== 6 || dayKeyOf(ymd(date)) !== sat) return undefined;
  return planOn(p, ymd(date));
}

export type PlanError = "plan_over" | "not_today" | "wrong_hour" | "wrong_place";

/** Whether a plan can still be taken on at `t`: not after its window has closed. */
export function planOpen(plan: Plan, t: Ymd & { hour: number }): boolean {
  const today = utc(t).getTime();
  const day = utc(plan.date).getTime();
  return today < day || (today === day && t.hour < plan.hours.to);
}

/** Whether the Player is keeping the plan: on the day, in the window, at the place. Null when they are. */
export function checkPlanAttendance(plan: Plan, t: Ymd & { hour: number }, place: string): PlanError | null {
  if (!planOpen(plan, t)) return "plan_over";
  if (dayKeyOf(t) !== plan.dateKey) return "not_today";
  if (!inHours(plan.hours, t.hour)) return "wrong_hour";
  return plan.places.includes(place) ? null : "wrong_place";
}

/** "Sat 16:00-22:00" */
export function planWhen(plan: Pick<PlanTemplate, "weekday" | "hours">): string {
  const day = plan.weekday === 6 ? "Saturday" : "Sunday";
  const f = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
  return `${day} ${f(plan.hours.from)}-${f(plan.hours.to)}`;
}

/**
 * The accepted plan with `friendId` that is on now (its day, its window), if any: meeting the
 * friend then starts the outing.
 */
export function outingNow<P extends Plan & { status: PlanStatus }>(
  plans: readonly P[],
  friendId: string,
  t: Ymd & { hour: number },
): P | undefined {
  return plans.find(
    (p) => p.friend === friendId && p.status === "accepted" && p.dateKey === dayKeyOf(t) && inHours(p.hours, t.hour),
  );
}
