import { shiftOn } from "../attendance";
import { gameToReal, realToGame, weekdayOf } from "../clock";
import type { WorkSchedule } from "../schema/companies";
import { festivalCalendar } from "../seasons/festivals";
import { catalog } from "../shop";
import type { OfficeTheme } from "../world/office-theme";
import { seededRng } from "../world/random";
import type { Rating } from "./career";

/**
 * Office life: the manager's mood, punching in at the biometric machine, work-from-home days,
 * appraisal season's self-review and drama, Friday team lunches, Secret Santa and the small events
 * (a birthday cake, the Diwali party, a fire drill). Pure; the Worker stores `OfficeLife` in the
 * economy document and decides everything with these functions.
 */

/** How a workday started: punched in on time, punched in late, or worked from home. */
export type PunchKind = "on-time" | "late" | "wfh";

export type OfficeLife = {
  /** The manager's mood, 0-100. */
  managerMood: number;
  /** On-time punches in a row (a WFH day keeps it, a late one breaks it). */
  streak: number;
  /** Game dates ("2027-03-14") punched in lately, and how; the last 14 are kept. */
  punches: Record<string, PunchKind>;
  /** Work Items whose deadlines fell before this real instant have been counted into the mood. */
  workCountedTo: number | null;
  /** The game month the mood last drifted back toward normal. */
  driftMonth: string | null;
  /** This appraisal year's self-review. */
  selfReview: { year: number; rating: Rating } | null;
  /** The game week (its Monday) whose team lunch was answered. */
  lunchWeek: string | null;
  /** This year's Secret Santa: what you gave and what you got. */
  santa: { year: number; gave: string; got: string } | null;
  /** Office events answered: "date:event" → the choice; the last 20 kept. */
  events: Record<string, string>;
  /** The drama that came with April's letter. */
  letter: { month: string; drama: string } | null;
};

export const MANAGER_START = 60;
/** Where the manager's mood settles when nothing happens: 20% of the way back each game month. */
export const MANAGER_NORMAL = 55;
const MANAGER_DRIFT = 0.2;

export function newOfficeLife(): OfficeLife {
  return {
    managerMood: MANAGER_START,
    streak: 0,
    punches: {},
    workCountedTo: null,
    driftMonth: null,
    selfReview: null,
    lunchWeek: null,
    santa: null,
    events: {},
    letter: null,
  };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The manager's mood moved by `delta`, kept 0-100. */
export function nudgeManager(o: OfficeLife, delta: number): OfficeLife {
  return { ...o, managerMood: clamp(Math.round(o.managerMood + delta), 0, 100) };
}

/** What the Manager chip says. */
export function managerLabel(mood: number): { emoji: string; label: string } {
  if (mood >= 80) return { emoji: "😄", label: "Khush" };
  if (mood >= 60) return { emoji: "🙂", label: "Theek-thaak" };
  if (mood >= 40) return { emoji: "😐", label: "Serious" };
  if (mood >= 20) return { emoji: "😠", label: "Naraz" };
  return { emoji: "🤬", label: "Gussa" };
}

/** Once a game month the mood drifts back toward normal: managers forget, a little. */
export function driftManager(o: OfficeLife, month: string): OfficeLife {
  if (o.driftMonth === month) return o;
  if (o.driftMonth === null) return { ...o, driftMonth: month };
  const moved = nudgeManager(o, (MANAGER_NORMAL - o.managerMood) * MANAGER_DRIFT);
  return { ...moved, driftMonth: month };
}

// ---- Punching in ----

const pad = (n: number) => String(n).padStart(2, "0");
type Day = { year: number; month: number; day: number };
const dateKey = (d: Day) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;

function shiftDay(d: Day, days: number): Day {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day + days);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** You can punch in from two game hours before the shift until it ends; on time up to an hour in. */
export const EARLY_MINUTES = 120;
export const ON_TIME_MINUTES = 60;

/** A workday open for punching in: its game date, and real instants it starts, is late from, and ends. */
export type ShiftNow = { date: string; startsAt: number; lateAt: number; endsAt: number };

/** The workday open for punching in now (today's, or a night shift from yesterday), or null. */
export function shiftNow(schedule: WorkSchedule, seed: number, now: number): ShiftNow | null {
  const t = realToGame(now);
  const today: Day = { year: t.year, month: t.month, day: t.day };
  for (const d of [today, shiftDay(today, -1)]) {
    const shift = shiftOn(schedule, d, seed);
    if (!shift) continue;
    const [sh = 0, sm = 0] = shift.start.split(":").map(Number);
    const [eh = 0, em = 0] = shift.end.split(":").map(Number);
    const startsAt = gameToReal({ ...d, hour: sh, minute: sm });
    const overnight = eh * 60 + em <= sh * 60 + sm;
    const endsAt = gameToReal({ ...(overnight ? shiftDay(d, 1) : d), hour: eh, minute: em });
    // A game minute's length depends on the month's length: measure it on this shift.
    const minutes = eh * 60 + em - (sh * 60 + sm) + (overnight ? 1440 : 0);
    const perMinute = (endsAt - startsAt) / minutes;
    const lateAt = startsAt + ON_TIME_MINUTES * perMinute;
    if (now >= startsAt - EARLY_MINUTES * perMinute && now < endsAt)
      return { date: dateKey(d), startsAt, lateAt, endsAt };
  }
  return null;
}

/** Every fifth on-time day in a row, the manager notices. */
export const STREAK_EVERY = 5;
export const PUNCH_MOOD: Readonly<Record<Exclude<PunchKind, "wfh">, number>> = { "on-time": 1, late: -4 };
export const STREAK_BONUS = 3;
const PUNCHES_KEPT = 14;

function keepLast<T>(record: Record<string, T>, n: number): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-n),
  );
}

export type Punched = { office: OfficeLife; kind: PunchKind; line: string };

/** Punching in at the biometric machine for `shift`: on time or late, once a workday. */
export function punchIn(o: OfficeLife, shift: ShiftNow, now: number): Punched | { error: "already_punched" } {
  if (o.punches[shift.date]) return { error: "already_punched" };
  const kind: PunchKind = now <= shift.lateAt ? "on-time" : "late";
  const streak = kind === "on-time" ? o.streak + 1 : 0;
  const bonus = kind === "on-time" && streak % STREAK_EVERY === 0 ? STREAK_BONUS : 0;
  const office = nudgeManager(
    { ...o, streak, punches: keepLast({ ...o.punches, [shift.date]: kind }, PUNCHES_KEPT) },
    PUNCH_MOOD[kind] + bonus,
  );
  const line =
    kind === "late"
      ? "Beep. 'Thank you.' The manager walks past, looks at the clock, says nothing. Loudly."
      : bonus > 0
        ? `On time, ${streak} days running. Manager: 'Good consistency!' (in the team chat, with a 👏)`
        : "Beep. 'Thank you.' On time. The guard nods like you are family.";
  return { office, kind, line };
}

// ---- Work from home ----

/** WFH days a week the office allows: its policy, but at least 1 and at most 2. */
export function wfhAllowance(schedule: Pick<WorkSchedule, "wfhDays">): number {
  return clamp(schedule.wfhDays.length, 1, 2);
}

/** The Monday ("2027-03-08") of a game date's week. */
export function weekOf(date: string): string {
  const [y = 0, m = 0, d = 0] = date.split("-").map(Number);
  const back = (weekdayOf(y, m, d) + 6) % 7;
  return dateKey(shiftDay({ year: y, month: m, day: d }, -back));
}

/** WFH days taken in the week of `date`. */
export function wfhInWeek(o: OfficeLife, date: string): number {
  const week = weekOf(date);
  return Object.entries(o.punches).filter(([d, k]) => k === "wfh" && weekOf(d) === week).length;
}

/** Over the allowance, each WFH day costs this much of the manager's mood. */
export const WFH_OVERUSE = -3;

/** Working from the home laptop for `shift`: no commute; past the allowance the manager minds. */
export function workFromHome(
  o: OfficeLife,
  shift: ShiftNow,
  allowance: number,
): (Punched & { over: boolean }) | { error: "already_punched" } {
  if (o.punches[shift.date]) return { error: "already_punched" };
  const over = wfhInWeek(o, shift.date) >= allowance;
  const office = nudgeManager(
    { ...o, punches: keepLast({ ...o.punches, [shift.date]: "wfh" }, PUNCHES_KEPT) },
    over ? WFH_OVERUSE : 0,
  );
  const line = over
    ? "WFH again. Manager: 'Camera on karo please. Aur sab theek hai na?'"
    : "Logged in from home. No commute, chai from your own kitchen, pyjamas below the camera.";
  return { office, kind: "wfh", line, over };
}

// ---- Work Items ----

/** Each missed Work Item costs the manager's mood; each well-done one (quality 75+) helps a little. */
export const MISSED_ITEM = -2;
export const GOOD_ITEM = 1;
export const GOOD_QUALITY = 75;

/** The mood change for Work Items that came due: capped so one bad week is not the end. */
export function workMood(missed: number, qualities: readonly number[]): number {
  const good = qualities.filter((q) => q >= GOOD_QUALITY).length;
  return clamp(missed * MISSED_ITEM + good * GOOD_ITEM, -10, 6);
}

// ---- Appraisal season ----

/** March is self-review month; April's letters bring the hike. */
export function appraisalSeason(month: number): "self-review" | "letters" | null {
  if (month === 3) return "self-review";
  if (month === 4) return "letters";
  return null;
}

/** Writing the self-review, in March: once per appraisal year. */
export function writeSelfReview(
  o: OfficeLife,
  year: number,
  month: number,
  rating: Rating,
): OfficeLife | { error: "not_appraisal_season" | "already_reviewed" } {
  if (month !== 3) return { error: "not_appraisal_season" };
  if (o.selfReview?.year === year) return { error: "already_reviewed" };
  return { ...o, selfReview: { year, rating } };
}

/** Skipping the self-review costs this much on the appraisal score. */
export const NO_SELF_REVIEW = -3;

/**
 * What the manager's mood (and a skipped self-review) does to the appraisal score: up to 8 points
 * either way, so a happy manager can lift a 3 to a 4, and a sulking one drop it.
 */
export function appraisalNudge(o: OfficeLife, year: number): number {
  const mood = clamp(Math.round((o.managerMood - 50) / 5), -8, 8);
  return mood + (o.selfReview?.year === year ? 0 : NO_SELF_REVIEW);
}

const COLLEAGUES = ["Sharma ji", "Neha", "Rohit", "Pooja", "Vikram", "Ankit", "Simran", "Gupta ji"];
const COLLEAGUE_DRAMA = [
  "got 'Outstanding' for organising the Diwali rangoli.",
  "is updating their LinkedIn headline in the cafeteria. Loudly.",
  "says 'it's not about the money' and then asks everyone their hike.",
  "has booked the Taj meeting room 'to discuss the bell curve' with HR.",
  "got promoted. Nobody knows what they do. They don't either.",
];

/** The line that comes with April's letter: how the self-review went, and the office's gossip. */
export function appraisalDrama(self: Rating | null, rating: Rating, hike: number, seed: string): string {
  const pct = `${Math.round(hike * 100)}%`;
  let first: string;
  if (self === null) first = "You skipped the self-review. HR filled it in for you: 'Meets expectations'.";
  else if (self >= rating + 2)
    first = `You gave yourself ${self}/5. Khanna sir: 'Bell curve, beta. Bell curve.' You got ${rating}.`;
  else if (self > rating) first = `You asked for ${self}, got ${rating}. 'Next year pakka,' says the manager. Again.`;
  else if (self < rating) first = `You rated yourself ${self}, got ${rating}. Humility pays: exactly ${pct}.`;
  else first = `You said ${self}, the manager said ${rating}. Rare agreement; frame it.`;
  const rng = seededRng(`drama:${seed}`);
  return `${first} Meanwhile ${rng.pick(COLLEAGUES)} ${rng.pick(COLLEAGUE_DRAMA)}`;
}

// ---- Friday team lunch ----

export type Restaurant = { name: string; share: number };

/** Near each kind of office, where the team goes; `share` is your split of the bill. */
export const RESTAURANTS: Readonly<Record<OfficeTheme, readonly Restaurant[]>> = {
  glass: [
    { name: "Sagar Ratna, Cyber Hub (dosa for 12)", share: 650 },
    { name: "A Cyber Hub brewery's lunch buffet", share: 1_200 },
    { name: "The Punjabi place at Cyber Hub with the tandoor", share: 900 },
  ],
  itpark: [
    { name: "Haldiram's, Sector 62 (chhole bhature round)", share: 450 },
    { name: "Biryani by the kilo near Sector 63", share: 550 },
    { name: "The IT park food court's unlimited thali", share: 300 },
  ],
  heritage: [
    { name: "Saravana Bhavan, Janpath (mini tiffin all round)", share: 550 },
    { name: "A Punjabi restaurant in CP's Inner Circle", share: 1_100 },
    { name: "Wenger's patties and Keventers shakes on the lawn", share: 400 },
  ],
  startup: [
    { name: "Momos and thukpa at Nehru Place", share: 350 },
    { name: "An Okhla Phase 3 café with avocado toast", share: 900 },
    { name: "Pizza ordered to the ping-pong table", share: 450 },
  ],
};

/** About every other Friday the team goes out. */
export const LUNCH_CHANCE = 0.5;
export const LUNCH_MOOD = 6;
export const LUNCH_MANAGER = 4;
export const LUNCH_SKIP_MANAGER = -1;

/** The team lunch on a game date, if there is one: Fridays only, seeded per Player and week. */
export function lunchInviteOn(playerId: string, date: string, theme: OfficeTheme): Restaurant | null {
  const [y = 0, m = 0, d = 0] = date.split("-").map(Number);
  if (weekdayOf(y, m, d) !== 5) return null;
  const rng = seededRng(`lunch:${playerId}:${date}`);
  if (!rng.chance(LUNCH_CHANCE)) return null;
  return rng.pick(RESTAURANTS[theme]);
}

export type Lunched = { office: OfficeLife; cost: number; mood: number; line: string };

/** Going (and splitting the bill) or skipping this Friday's lunch; once a week. */
export function answerLunch(
  o: OfficeLife,
  date: string,
  restaurant: Restaurant,
  go: boolean,
): Lunched | { error: "already_answered" } {
  const week = weekOf(date);
  if (o.lunchWeek === week) return { error: "already_answered" };
  const answered = { ...o, lunchWeek: week };
  if (!go)
    return {
      office: nudgeManager(answered, LUNCH_SKIP_MANAGER),
      cost: 0,
      mood: 0,
      line: "You stay back with a tiffin. The team photo goes on the group without you.",
    };
  return {
    office: nudgeManager(answered, LUNCH_MANAGER),
    cost: restaurant.share,
    mood: LUNCH_MOOD,
    line: `${restaurant.name}. Splitwise says ₹${restaurant.share.toLocaleString("en-IN")}. The manager laughs at your joke. Twice.`,
  };
}

// ---- Secret Santa ----

/** The office's Secret Santa budget. */
export const SANTA_BUDGET = 500;
/** A gift at least this much of the budget looks thoughtful. */
const THOUGHTFUL = 0.6;

/** What can be gifted: things from the shops (not food), from ₹99 up to the budget. */
export function santaOptions(): { id: string; name: string; emoji: string; price: number }[] {
  return catalog.items
    .filter((i) => i.kind === "goods" && i.price >= 99 && i.price <= SANTA_BUDGET)
    .map((i) => ({ id: i.id, name: i.name, emoji: i.emoji, price: i.price }))
    .sort((a, b) => a.price - b.price);
}

export const FUNNY_GIFTS: readonly string[] = [
  "A mug that says 'World's Okayest Employee'.",
  "A stress ball shaped like a laptop. It has seen things.",
  "Three Dairy Milks and a Post-it: 'sorry, budget'.",
  "A plastic desk plant. Low maintenance, like your hike.",
  "A 'Do Not Disturb, In A Meeting' sign for your face.",
  "A calendar of motivational quotes, all of them in Comic Sans.",
  "A USB fan for the one AC vent that never works.",
  "Soan papdi. Of course it's soan papdi.",
];

/** The most the gift you get back is worth: the colleagues who draw your name keep it cheap. */
const RECEIVED_MAX = 250;

export type Gifted = {
  office: OfficeLife;
  cost: number;
  mood: number;
  got: string;
  /** The catalog item that lands in the bag with the funny note. */
  gotItem: string;
  line: string;
};

/** The thing you get from your Secret Santa, a shop item picked the same way every time. */
export function santaReceived(playerId: string, year: number): string {
  const cheap = santaOptions().filter((i) => i.price <= RECEIVED_MAX);
  return seededRng(`santa-item:${playerId}:${year}`).pick(cheap).id;
}

/** Giving your Secret Santa gift, in December: once a year; you get a funny one back. */
export function giveSanta(
  o: OfficeLife,
  playerId: string,
  year: number,
  month: number,
  itemId: string,
): Gifted | { error: "not_santa_season" | "already_gifted" | "not_a_gift" } {
  if (month !== 12) return { error: "not_santa_season" };
  if (o.santa?.year === year) return { error: "already_gifted" };
  const item = santaOptions().find((i) => i.id === itemId);
  if (!item) return { error: "not_a_gift" };
  const got = seededRng(`santa:${playerId}:${year}`).pick(FUNNY_GIFTS);
  const thoughtful = item.price >= SANTA_BUDGET * THOUGHTFUL;
  return {
    office: nudgeManager({ ...o, santa: { year, gave: item.id, got } }, thoughtful ? 3 : 1),
    cost: item.price,
    mood: 5,
    got,
    gotItem: santaReceived(playerId, year),
    line: thoughtful
      ? `Your ${item.name} is the hit of the exchange. You got: ${got}`
      : `Your ${item.name} gets a polite 'aww'. You got: ${got}`,
  };
}

// ---- Small office events ----

export type OfficeEventId = "birthday" | "diwali" | "fire-drill";
export type EventChoice = { id: string; label: string; cost: number; mood: number; manager: number; reply: string };
export type OfficeEvent = { id: OfficeEventId; title: string; line: string; choices: readonly EventChoice[] };

const EVENTS: Readonly<Record<OfficeEventId, Omit<OfficeEvent, "line">>> = {
  birthday: {
    id: "birthday",
    title: "Birthday cake in the pantry",
    choices: [
      {
        id: "chip-in",
        label: "Chip in ₹200 and sing (off-key)",
        cost: 200,
        mood: 3,
        manager: 1,
        reply: "Cake on the face, as tradition demands. The manager cuts the second slice for you.",
      },
      {
        id: "just-cake",
        label: "Just take a slice",
        cost: 0,
        mood: 2,
        manager: -1,
        reply: "Black forest, slightly melted. The contribution sheet notices.",
      },
    ],
  },
  diwali: {
    id: "diwali",
    title: "Diwali office party",
    choices: [
      {
        id: "party",
        label: "Join the party: rangoli, mithai, the dance-off",
        cost: 0,
        mood: 6,
        manager: 3,
        reply: "Your team wins best rangoli. The manager dances to 'Badtameez Dil'. Nobody will forget.",
      },
      {
        id: "leave-early",
        label: "Grab a mithai box and leave before the traffic",
        cost: 0,
        mood: 1,
        manager: -2,
        reply: "Home by 6. The party photos arrive by 8. You are in none of them.",
      },
    ],
  },
  "fire-drill": {
    id: "fire-drill",
    title: "Fire drill",
    choices: [
      {
        id: "walk-down",
        label: "Walk down the stairs to the assembly point",
        cost: 0,
        mood: -1,
        manager: 2,
        reply: "Fourteen floors down, a headcount, a lecture from the safety officer. You are counted. You count.",
      },
      {
        id: "hide",
        label: "Stay at your desk, 'finishing something'",
        cost: 0,
        mood: 1,
        manager: -3,
        reply: "The fire warden finds you. Your name is read out at the assembly point.",
      },
    ],
  },
};

const BIRTHDAY_CHANCE = 0.12;
const DRILL_CHANCE = 0.06;
/** The Diwali party is on a workday in the week before Diwali. */
const DIWALI_PARTY_DAYS = 6;

function dayNum(d: Day): number {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day);
  return Math.round(t.getTime() / 86_400_000);
}

/** The office event on a workday, if any: the Diwali party in Diwali week, else a seeded cake or drill. */
export function officeEventOn(playerId: string, date: string): OfficeEvent | null {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const diwali = festivalCalendar(year).find((f) => f.id === "diwali");
  if (diwali) {
    const before = dayNum(diwali.start) - dayNum({ year, month, day });
    if (before > 0 && before <= DIWALI_PARTY_DAYS)
      return { ...EVENTS.diwali, line: "Diyas on every desk, a rangoli by reception, mithai boxes in the pantry." };
  }
  const rng = seededRng(`office-event:${playerId}:${date}`);
  const roll = rng.next();
  if (roll < BIRTHDAY_CHANCE)
    return {
      ...EVENTS.birthday,
      line: `It's ${rng.pick(COLLEAGUES)}'s birthday. There is cake. There is a card to sign.`,
    };
  if (roll < BIRTHDAY_CHANCE + DRILL_CHANCE)
    return {
      ...EVENTS["fire-drill"],
      line: "The alarm goes off at 11. 'It's a drill,' says HR. 'Probably,' says the guard.",
    };
  return null;
}

const EVENTS_KEPT = 20;

/** Answering today's event: once per event day. */
export function answerEvent(
  o: OfficeLife,
  date: string,
  event: OfficeEvent,
  choiceId: string,
): { office: OfficeLife; choice: EventChoice } | { error: "already_answered" | "unknown_choice" } {
  const key = `${date}:${event.id}`;
  if (o.events[key]) return { error: "already_answered" };
  const choice = event.choices.find((c) => c.id === choiceId);
  if (!choice) return { error: "unknown_choice" };
  return {
    office: nudgeManager({ ...o, events: keepLast({ ...o.events, [key]: choice.id }, EVENTS_KEPT) }, choice.manager),
    choice,
  };
}
