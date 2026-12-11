import type { FriendId } from "./friends";
import { inHours } from "./friends";

/**
 * Weekend plans: a friend asks on the phone ("Hauz Khas chalein?"), the Player accepts, and turning
 * up at that place on that day in that window gives an energy boost and a big Friendship gain.
 * Two plans are on offer each weekend, picked from the list by the week, from friends the Player
 * already knows (level 1 or more).
 */
export type PlanTemplate = {
  id: string;
  friend: FriendId;
  /** The question as the friend sends it. */
  ask: string;
  /** Where to be: any of these place keys. */
  places: readonly string[];
  /** Where, said simply. */
  placeName: string;
  /** 6 = Saturday, 0 = Sunday. */
  weekday: 0 | 6;
  hours: { from: number; to: number };
  /** Energy the outing gives (it is fun; it is also exhausting, but we do not say that). */
  energy: number;
  /** What the friend says when you show up. */
  arrive: string;
};

export const PLAN_TEMPLATES: readonly PlanTemplate[] = [
  {
    id: "hauz-khas",
    friend: "ritika",
    ask: "Hauz Khas chalein? Deer Park mein walk, phir lake ke saamne coffee. Saturday shaam?",
    places: ["station:hauz-khas", "area:hauz-khas"],
    placeName: "Hauz Khas",
    weekday: 6,
    hours: { from: 16, to: 22 },
    energy: 25,
    arrive: "Aa gaye! Deer Park mein ek hiran ne meri selfie spoil kar di. Best Saturday.",
  },
  {
    id: "cp-momos",
    friend: "bunty",
    ask: "CP mein momos? Inner Circle pe ghoomenge, Wenger's ke bahar milte hain. Saturday!",
    places: ["station:rajiv-chowk", "hub:connaught-place"],
    placeName: "Connaught Place",
    weekday: 6,
    hours: { from: 17, to: 23 },
    energy: 20,
    arrive: "Bhai momos ki chutney ne aankh mein aansu la diye. Khushi ke. Shayad.",
  },
  {
    id: "sector-18",
    friend: "sameer",
    ask: "Sunday ko Sector 18 aaja. Atta market mein shawarma, phir bas ghoomenge.",
    places: ["station:noida-sector-18", "hub:noida-sector-18"],
    placeName: "Noida Sector 18",
    weekday: 0,
    hours: { from: 16, to: 22 },
    energy: 20,
    arrive: "Aa gaya! Chal pehle shawarma, phir baaki baatein. Priorities.",
  },
  {
    id: "chandni-parathe",
    friend: "bunty",
    ask: "Sunday subah Chandni Chowk? Paranthe Wali Gali ke parathe. Jaldi uthna padega (main nahi uthunga, tu utha dena).",
    places: ["station:chandni-chowk", "hub:chandni-chowk"],
    placeName: "Chandni Chowk",
    weekday: 0,
    hours: { from: 8, to: 14 },
    energy: 25,
    arrive: "Rabri wala paratha. Bhai. Main yahin rehne wala hoon ab.",
  },
  {
    id: "lajpat-momos",
    friend: "sameer",
    ask: "Lajpat Nagar chal Saturday. Dolma Aunty ke momos, phir central market mein bargaining.",
    places: ["station:lajpat-nagar", "area:lajpat-nagar"],
    placeName: "Lajpat Nagar",
    weekday: 6,
    hours: { from: 14, to: 21 },
    energy: 20,
    arrive: "Aunty ne mujhe pehchaan liya! Ya shayad sabko 'beta' bolti hain.",
  },
  {
    id: "india-gate",
    friend: "ritika",
    ask: "Sunday India Gate? Ice cream, lawns, aur 'kal se gym' wali baatein.",
    places: ["station:central-secretariat", "station:khan-market"],
    placeName: "India Gate (Central Secretariat)",
    weekday: 0,
    hours: { from: 17, to: 23 },
    energy: 25,
    arrive: "Do ice cream le li. Ek tumhari. Dono main kha sakti hoon, warn kar rahi hoon.",
  },
];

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
