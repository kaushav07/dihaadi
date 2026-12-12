import type { BatchItem } from "drizzle-orm/batch";
import { realToGame } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { bossEventFor } from "../../shared/economy/career";
import { passOut } from "../../shared/economy/civil-services";
import { addMood, callOn, missCall, missedCallText, SEND_OFF } from "../../shared/economy/family";
import { flatFor, gameWeek, settleWeeks } from "../../shared/economy/flatmates";
import { addMonths } from "../../shared/economy/months";
import {
  countMilestone,
  type EconomyState,
  isStepUp,
  type Move,
  newEconomy,
  notify,
  settleMonth,
} from "../../shared/economy/state";
import { gameDateKey, gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { HIRING_ROLE_ID } from "../../shared/jobs/postings";
import { finalSettlement, monthLabel, monthsBetween } from "../../shared/pay-day";
import type { Db } from "../db";
import type { JobRow } from "../db/schema";
import { economyStore, type Guard, type Loaded } from "./store";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Game months settled per request at most; the rest wait for the next one. */
const MAX_MONTHS = 12;

/** A fresh document starts settled up to last month: nothing is owed for the time before it. */
function freshFor(now: number): () => EconomyState {
  return () => ({ ...newEconomy(), settledThrough: addMonths(gameMonthKey(gameMonthOf(now)), -1) });
}

/** The most recent family call whose ringing ended in the last three game days, if any. */
function lastEndedCall(playerId: string, now: number) {
  const t = realToGame(now);
  for (let back = 0; back < 3; back++) {
    const d = new Date(Date.UTC(t.year, t.month - 1, t.day - back));
    const call = callOn(playerId, { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
    if (call && (back > 0 || t.hour >= call.to)) return call;
  }
  return null;
}

/** Notes from settled flat weeks kept in the inbox at most, so a long break does not flood it. */
const FLAT_NOTES = 3;

/**
 * The household for the current lease (made for a new shared flat, dropped on leaving one), with
 * the weeks that ended since it was last seen settled. The same object when nothing changed.
 */
export function catchUpFlat(state: EconomyState, playerId: string, now: number): EconomyState {
  const week = gameWeek(realToGame(now));
  const household = flatFor(state.flat, state.lease, playerId, week);
  if (!household) return state.flat === null ? state : { ...state, flat: null };
  if (household.week >= week) return household === state.flat ? state : { ...state, flat: household };
  const r = settleWeeks(household, week, playerId);
  let next: EconomyState = { ...state, flat: r.flat };
  if (r.mood !== 0) next = { ...next, mood: addMood(next.mood, r.mood, now) };
  const month = gameMonthKey(gameMonthOf(now));
  for (const text of r.notes.slice(-FLAT_NOTES)) next = notify(next, { month, kind: "home", text });
  return next;
}

/**
 * Brings a Life's economy up to date, lazily (ADR 0005): settles each game month that ended
 * (bills, rent, SIP, card, appraisal), ends a Job whose notice period is over (joining the
 * accepted offer), raises this month's boss event, and counts a family call that rang out.
 * One atomic commit; a lost race just means another request did it. Returns the fresh document.
 */
export async function syncEconomy(db: Db, playerId: string, now: number): Promise<Loaded & { balance: number }> {
  const store = economyStore(db);
  const loaded = await store.load(playerId, freshFor(now));
  const [balance0, job] = await Promise.all([store.balance(playerId), store.job(playerId)]);
  let state = loaded.state;
  let balance = balance0 ?? 0;
  const moves: Move[] = [];
  const extras: ((guard: Guard) => BatchItem<"sqlite">)[] = [];
  let changed = false;
  const thisMonth = gameMonthKey(gameMonthOf(now));

  // The notice period ends: the Job goes, the accepted offer (if any) starts.
  let currentJob: JobRow | null = job;
  const notice = state.career.notice;
  if (notice && now >= notice.endsAt) {
    changed = true;
    const offer = state.career.offer;
    if (currentJob) {
      const ending = currentJob;
      for (const i of [0, 1])
        extras.push((g) => store.endJob(playerId, g, ending, new Date(notice.endsAt))[i] as BatchItem<"sqlite">);
      // Pay day pays the Job held at month end: the old one settles the part-month worked now.
      const oldCompany = companies.find((c) => c.id === ending.companyId);
      const settlement = finalSettlement(
        {
          companyId: ending.companyId,
          title: ending.title,
          ctc: ending.ctc,
          level: ending.level,
          variablePayPercent: oldCompany?.variablePayPercent ?? 0,
          startedGameDate: ending.startedGameDate,
        },
        gameDateKey(notice.endsAt),
      );
      if (settlement && !(await store.paidMonth(playerId, settlement.month))) {
        const note = `Final settlement: ${oldCompany?.name ?? ending.title} (${settlement.days} days of ${monthLabel(settlement.month)})`;
        extras.push((g) => store.settle(playerId, g, settlement.month, settlement.inHand, note));
        state = notify(state, {
          month: thisMonth,
          kind: "career",
          text: `Full and final settlement: ${rupees(settlement.inHand)} for ${settlement.days} days of ${monthLabel(settlement.month)}. HR says the rest "will reflect in 45 working days".`,
        });
      }
      state = notify(state, {
        month: thisMonth,
        kind: "career",
        text: "Last working day. Farewell samosas, a card nobody signed, and freedom.",
      });
    }
    currentJob = null;
    if (offer) {
      const company = companies.find((c) => c.id === offer.companyId);
      if (company) {
        const started: JobRow = {
          playerId,
          companyId: company.id,
          // KaamDhanda openings are Level bands, which hire engineers: a support desk switch is a career change.
          roleId: HIRING_ROLE_ID,
          level: offer.level,
          title: offer.title,
          ctc: offer.ctc,
          workSchedule: company.workSchedule,
          startedAt: new Date(notice.endsAt),
          startedGameDate: gameDateKey(notice.endsAt),
        };
        if (isStepUp(job?.level ?? null, offer.level)) state = countMilestone(state, "promotions");
        extras.push((g) => store.startJob(g, started));
        currentJob = started;
        state = notify(state, {
          month: thisMonth,
          kind: "career",
          text: `Joined ${company.name} as ${offer.title}. New ID card, same chai.`,
        });
      }
    }
    state = {
      ...state,
      career: {
        ...state.career,
        notice: null,
        offer: null,
        levelSince: currentJob ? thisMonth : null,
        goodwill: 0,
        boss: null,
      },
    };
  }

  // The Foundation Course ends: the first posting.
  const posted = passOut(state.civil, now);
  if (posted && currentJob) {
    changed = true;
    state = notify(
      { ...state, civil: posted.civil },
      { month: thisMonth, kind: "career", text: `Passed out of LBSNAA: posted as ${posted.job.title}.` },
    );
    extras.push((g) => store.updateJob(playerId, g, posted.job));
  }

  // Each ended month.
  const months = state.settledThrough ? monthsBetween(addMonths(state.settledThrough, 1), thisMonth, MAX_MONTHS) : [];
  for (const month of months) {
    changed = true;
    const company = currentJob ? (companies.find((c) => c.id === currentJob?.companyId) ?? null) : null;
    const review =
      month.endsWith("-03") && currentJob ? await store.review(playerId, addMonths(month, -11), month) : null;
    const r = settleMonth(state, {
      playerId,
      month,
      balance,
      job: currentJob && {
        companyId: currentJob.companyId,
        level: currentJob.level,
        ctc: currentJob.ctc,
        title: currentJob.title,
      },
      company,
      review,
    });
    state = r.state;
    for (const m of r.moves) {
      moves.push(m);
      balance += m.amount;
    }
    const a = r.appraisal;
    if (a && currentJob) {
      const set = { ctc: a.newCtc, level: a.promotedTo ?? currentJob.level, title: a.title };
      extras.push((g) => store.updateJob(playerId, g, set));
      currentJob = { ...currentJob, ...set };
    }
  }

  // This month's boss event (at most one a month, while employed and not on notice).
  if (currentJob && !state.career.notice && state.career.bossMonth !== thisMonth && !state.career.boss) {
    const event = bossEventFor(playerId, thisMonth);
    state = {
      ...state,
      career: { ...state.career, bossMonth: thisMonth, boss: event ? { eventId: event.id, month: thisMonth } : null },
    };
    changed = true;
  }

  // A family call that rang out unanswered.
  const call = lastEndedCall(playerId, now);
  if (call && (state.family.lastCallId ?? "") < call.id) {
    const missed = missCall(state.family, call.id);
    state = { ...state, family: missed.state };
    if (missed.mood !== 0) state = { ...state, mood: addMood(state.mood, missed.mood, now) };
    state = notify(state, {
      month: thisMonth,
      kind: "family",
      text: missedCallText(call.caller, missed.state.missedStreak),
    });
    changed = true;
  }

  // The family's send-off, once: "PG ke liye rakh lo, aur khaana time pe khaana."
  if (!state.family.sendOffSent) {
    state = notify(
      { ...state, family: { ...state.family, sendOffSent: true } },
      {
        month: thisMonth,
        kind: "family",
        text: 'Mummy: "₹15,000 bheje hain. PG ke liye rakh lo, aur khaana time pe khaana." ❤️',
      },
    );
    moves.push({ amount: SEND_OFF, note: "Mummy-Papa ne bheje: PG ke liye" });
    changed = true;
  }

  // The flat: a shared lease brings its flatmates, and each week that ended settles the rota.
  const flat = catchUpFlat(state, playerId, now);
  if (flat !== state) {
    state = flat;
    changed = true;
  }

  if (!changed) return { ...loaded, state, balance };
  const after = await store.commit(playerId, loaded.rev, state, moves, {
    extra: (guard) => extras.map((make) => make(guard)),
  });
  if (after === null) {
    // Someone else synced first: use theirs.
    const fresh = await store.load(playerId);
    return { ...fresh, balance: (await store.balance(playerId)) ?? 0 };
  }
  const reread = await store.load(playerId);
  return { ...reread, balance: after };
}
