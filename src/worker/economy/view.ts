import { realToGame } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { isWaterShort, monthBills, tankerCost } from "../../shared/economy/bills";
import { BOSS_EVENTS, nextRung, RATING_LABELS, rungName } from "../../shared/economy/career";
import { availableLimit, cardLimit, cardOwed, payableNow } from "../../shared/economy/credit-card";
import { moodAt, moodLabel, REPLIES, ringingAt, SEND_HOME_AMOUNTS } from "../../shared/economy/family";
import { FUNDS, fundNav, holdingValue, LUMP_MIN } from "../../shared/economy/funds";
import {
  BUYBACK_SPREAD,
  COIN_GRAMS,
  coinPrice,
  DIGITAL_MIN,
  GOLD_DAY_NAMES,
  goldDayOn,
  goldPrice,
  goldValue,
  nextGoldDay,
} from "../../shared/economy/gold";
import { HOUSING_OPTIONS, moveInCost, moveOutRefund, rentStatus } from "../../shared/economy/housing";
import { FD_RATES, fdMaturityMonth, fdMaturityValue, fdValueAt, navOf, sipValue } from "../../shared/economy/invest";
import { addMonths } from "../../shared/economy/months";
import { moodBadge, moodWorkFactor } from "../../shared/economy/mood";
import { powerAt } from "../../shared/economy/power";
import { type EconomyState, holdingOf, netWorth, PURCHASES } from "../../shared/economy/state";
import { gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import type { JobRow } from "../db/schema";

/** Whether a tanker is needed: a flat (not a PG) while water is short (April to July), not booked this month. */
export function tankerDue(state: EconomyState, month: string): boolean {
  return state.lease !== null && state.lease.kind !== "pg" && isWaterShort(month) && state.tankerMonth !== month;
}

/** Said wherever returns are shown. */
export const TAX_NOTE = "Returns shown before tax. Kept simple: the game ignores LTCG, STCG, TDS and exit loads.";

/** Ugao, the investing app: every fund with its NAV and holding, and gold with today's prices. */
export function investView(state: EconomyState, now: number) {
  const month = gameMonthKey(gameMonthOf(now));
  const t = realToGame(now);
  const today = goldDayOn(t);
  const next = nextGoldDay(t);
  const funds = FUNDS.map((f) => {
    const holding = holdingOf(state, f.id);
    const prev = fundNav(f.id, addMonths(month, -12));
    return {
      ...f,
      nav: fundNav(f.id, month),
      /** Last twelve months, as a fraction. */
      yearReturn: Math.round((fundNav(f.id, month) / prev - 1) * 1000) / 1000,
      holding: holding ? { ...holding, value: holdingValue(holding, f.id, month) } : null,
    };
  });
  const gold = state.gold;
  const goldWorth = goldValue(gold, month);
  const invested = funds.reduce((n, f) => n + (f.holding?.invested ?? 0), 0) + (gold?.invested ?? 0);
  const value = funds.reduce((n, f) => n + (f.holding?.value ?? 0), 0) + goldWorth;
  return {
    funds,
    lumpMin: LUMP_MIN,
    gold: {
      price: goldPrice(month),
      buyback: Math.floor(goldPrice(month) * (1 - BUYBACK_SPREAD)),
      holding: gold ? { ...gold, value: goldWorth } : null,
      digitalMin: DIGITAL_MIN,
      coins: COIN_GRAMS.map((g) => ({ grams: g, price: coinPrice(g, month, today !== null) })),
      today: today ? GOLD_DAY_NAMES[today] : null,
      next: { name: GOLD_DAY_NAMES[next.id], inDays: next.inDays, on: next.on },
    },
    invested,
    value,
    taxNote: TAX_NOTE,
  };
}

/** The whole economy as the phone apps show it. */
export function economyView(input: {
  playerId: string;
  state: EconomyState;
  balance: number;
  cityId: string;
  job: JobRow | null;
  now: number;
}) {
  const { state, balance, job, now } = input;
  const month = gameMonthKey(gameMonthOf(now));
  const lease = state.lease;
  const homeCity = lease?.cityId ?? input.cityId;
  const company = job ? companies.find((c) => c.id === job.companyId) : undefined;
  const call = ringingAt(input.playerId, now);
  const boss = state.career.boss ? BOSS_EVENTS.find((e) => e.id === state.career.boss?.eventId) : undefined;
  const mood = moodAt(state.mood, now);
  const { month: m } = gameMonthOf(now);
  return {
    now,
    month,
    balance,
    mood: moodView(mood),
    home: {
      lease,
      status: rentStatus(lease?.missed ?? 0),
      options: HOUSING_OPTIONS.map((o) => ({ ...o, cost: moveInCost(o) })),
      moveOut: lease ? moveOutRefund(lease, month) : null,
      bills: lease ? monthBills(lease, month, { inverter: state.inverterAt !== null, ro: state.ro }) : null,
      tanker: tankerDue(state, month) ? tankerCost(lease?.kind ?? "1rk") : null,
    },
    power: { ...powerAt(homeCity, state.inverterAt, now), cityId: homeCity },
    appliances: { inverter: state.inverterAt !== null, ro: state.ro, gadgets: state.gadgets },
    purchases: PURCHASES,
    savings: {
      rates: FD_RATES,
      fds: state.fds.map((fd) => ({
        ...fd,
        value: fdValueAt(fd, month),
        maturity: fdMaturityValue(fd),
        maturesIn: fdMaturityMonth(fd),
      })),
      sip: state.sip ? { ...state.sip, value: sipValue(state.sip, month) } : null,
      nav: navOf(month),
    },
    invest: investView(state, now),
    card: state.card
      ? {
          ...state.card,
          available: availableLimit(state.card),
          owed: cardOwed(state.card),
          payable: payableNow(state.card),
        }
      : null,
    cardOffer: !state.card && job ? cardLimit(job.ctc) : null,
    netWorth: netWorth(state, balance, month),
    career: {
      job: job
        ? {
            companyId: job.companyId,
            companyName: company?.name ?? job.companyId,
            title: job.title,
            level: job.level,
            rung: rungName(job.level),
            next: nextRung(job.level),
            ctc: job.ctc,
            noticePeriodDays: company?.noticePeriodDays ?? 30,
          }
        : null,
      notice: state.career.notice,
      offer: state.career.offer,
      boss: boss ? { id: boss.id, boss: boss.boss, line: boss.line, choices: boss.choices } : null,
      lastAppraisal: state.career.lastAppraisal
        ? { ...state.career.lastAppraisal, label: RATING_LABELS[state.career.lastAppraisal.rating] }
        : null,
      season: m === 3 ? "self-review" : m === 4 ? "letters" : null,
    },
    family: {
      // A call already answered or declined does not ring again.
      ringing: call && call.id !== state.family.lastCallId ? call : null,
      lastCallId: state.family.lastCallId,
      replies: REPLIES,
      missedStreak: state.family.missedStreak,
      sentHome: state.family.sentHome,
      amounts: SEND_HOME_AMOUNTS,
    },
    inbox: state.inbox,
  };
}

export type EconomyView = ReturnType<typeof economyView>;

/** Mood as the API shows it: the value, its words, the HUD badge and the work nudge. */
export function moodView(mood: number) {
  return { value: mood, label: moodLabel(mood), badge: moodBadge(mood), workFactor: moodWorkFactor(mood) };
}
