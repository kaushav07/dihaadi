import { rosterSeed } from "../attendance";
import { addGameMinutes, gameMinutesBetween, startOfGameDay } from "../clock";
import { pickWeighted, randomInt, seededRandom } from "../jobs/random";
import type { WorkSchedule } from "../schema/companies";
import { type Urgency, urgencies, type WorkItemTemplate } from "../schema/roles";
import { dateKey, dateOf, type GameDate, shiftDate, workWindow } from "./schedule";

/** How likely each Urgency is for a new Work Item; critical is rare. */
export const URGENCY_WEIGHTS: Record<Urgency, number> = { low: 40, medium: 35, high: 18, critical: 7 };

/** Work Items handed over on each working game day, inclusive. */
export const ITEMS_PER_DAY = { min: 2, max: 4 };

/** Work Items never arrive in the last stretch of a shift, so there is time to start. */
const LAST_ARRIVAL_BEFORE_END_MINUTES = 60;

/** Game minutes after joining mid-shift before the first Work Item lands, when the day's own have all gone by. */
export const FIRST_DAY_ITEM_AFTER_MINUTES = 20;

/** How many game days back an item can still be open or recently missed: a 72 hour deadline plus a day of slack. */
export const LOOKBACK_GAME_DAYS = 5;

/** What generation needs to know about the Player's Job. */
export type WorkContext = {
  playerId: string;
  /** When the Job started (real ms); it seeds generation and tags item ids, so a new Job gets new items. */
  jobStartedAt: number;
  schedule: WorkSchedule;
  templates: readonly WorkItemTemplate[];
};

/** A Work Item as generated: nothing is stored until the Player acts on it. */
export type WorkItem = {
  /** Deterministic: game date, index within the day, Job tag. */
  id: string;
  templateId: string;
  urgency: Urgency;
  /** Real ms when it landed in the inbox. */
  arrivesAt: number;
  /** Real ms of the deadline: arrival plus the template's base deadline in game time. */
  deadlineAt: number;
};

function jobTag(ctx: WorkContext): string {
  return ctx.jobStartedAt.toString(36);
}

/** Every Work Item that arrives on a game date; empty on week-offs. The same inputs always give the same items. */
export function workItemsForDay(ctx: WorkContext, date: GameDate): WorkItem[] {
  const window = workWindow(ctx.schedule, date, rosterSeed(ctx.playerId));
  if (!window || ctx.templates.length === 0) return [];
  const key = dateKey(date);
  const random = seededRandom(`work:${ctx.playerId}:${jobTag(ctx)}:${key}`);
  const count = randomInt(random, ITEMS_PER_DAY.min, ITEMS_PER_DAY.max);
  const latest = Math.max(window.start, window.end - LAST_ARRIVAL_BEFORE_END_MINUTES);
  const minutes = Array.from({ length: count }, () => randomInt(random, window.start, latest)).sort((a, b) => a - b);
  const dayStart = startOfGameDay(date.year, date.month, date.day);
  const available = urgencies.filter((u) => ctx.templates.some((t) => t.urgency === u));
  const items = minutes.map((minute, i) => {
    const urgency = pickWeighted(random, available, (u) => URGENCY_WEIGHTS[u]);
    const pool = ctx.templates.filter((t) => t.urgency === urgency);
    const template = pool[Math.floor(random() * pool.length)];
    if (!template) throw new RangeError(`no template for ${urgency}`);
    const arrivesAt = Math.ceil(addGameMinutes(dayStart, minute));
    return {
      id: `${key}.${i}.${jobTag(ctx)}`,
      templateId: template.id,
      urgency,
      arrivesAt,
      deadlineAt: Math.ceil(addGameMinutes(arrivesAt, template.baseDeadlineHours * 60)),
    };
  });
  // Joined mid-shift after the day's items were handed out: one easy item, so the first day is not an empty inbox.
  const joined = gameMinutesBetween(dayStart, ctx.jobStartedAt);
  const firstDay = joined >= window.start && joined < latest && items.every((i) => i.arrivesAt < ctx.jobStartedAt);
  if (!firstDay) return items;
  const easy = ctx.templates.filter((t) => t.urgency === "low");
  const template = (easy.length > 0 ? easy : ctx.templates)[
    Math.floor(random() * (easy.length || ctx.templates.length))
  ];
  if (!template) return items;
  const arrivesAt = Math.ceil(addGameMinutes(dayStart, Math.min(latest, joined + FIRST_DAY_ITEM_AFTER_MINUTES)));
  items.push({
    id: `${key}.${items.length}.${jobTag(ctx)}`,
    templateId: template.id,
    urgency: template.urgency,
    arrivesAt,
    deadlineAt: Math.ceil(addGameMinutes(arrivesAt, template.baseDeadlineHours * 60)),
  });
  return items;
}

/** Work Items that arrived in `[fromMs, toMs]` (and not before the Job started), oldest first. */
export function workItemsBetween(ctx: WorkContext, fromMs: number, toMs: number): WorkItem[] {
  const from = Math.max(fromMs, ctx.jobStartedAt);
  // An item generated for one game date can arrive after midnight on a night shift, so start a day early.
  const last = dateKey(dateOf(toMs));
  const items: WorkItem[] = [];
  for (let d = shiftDate(dateOf(from), -1); dateKey(d) <= last; d = shiftDate(d, 1)) {
    for (const item of workItemsForDay(ctx, d)) {
      if (item.arrivesAt >= from && item.arrivesAt <= toMs) items.push(item);
    }
  }
  return items.sort((a, b) => a.arrivesAt - b.arrivesAt);
}

/** A Work Item by its id, if that id is one this Player's Job generates and it has arrived by `nowMs`. */
export function findWorkItem(ctx: WorkContext, id: string, nowMs: number): WorkItem | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})\.(\d+)\.([0-9a-z]+)$/.exec(id);
  if (!match || match[5] !== jobTag(ctx)) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  try {
    startOfGameDay(date.year, date.month, date.day);
  } catch {
    return null;
  }
  const item = workItemsForDay(ctx, date).find((i) => i.id === id);
  return item && item.arrivesAt >= ctx.jobStartedAt && item.arrivesAt <= nowMs ? item : null;
}
