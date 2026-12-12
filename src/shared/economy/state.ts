import { type Kitchen, newKitchen } from "../cooking";
import { type HorrorStates, newHorrorStates, normalizeHorror } from "../horror/rules";
import type { MonthKey } from "../pay-day";
import { newRto, type RtoState } from "../rto";
import type { Company } from "../schema/companies";
import { DATING_START, type DatingState } from "../social/dating";
import type { Rsvp } from "../social/weddings";
import { normalizeTutorial, TUTORIAL_START, type Tutorial } from "../tutorial";
import { monthBills } from "./bills";
import { type Appraisal, appraise, CAREER_LADDER, type ReviewInput } from "./career";
import { type CivilState, civilOffer, SERVICES } from "./civil-services";
import { type Card, cardOwed, statement } from "./credit-card";
import { type Exams, LIBRARY, NEW_EXAMS, serviceFor, settleExam, TRACKS } from "./exams";
import { FAMILY_START, type FamilyState, type MoodRecord } from "./family";
import type { VisitState } from "./family-visit";
import type { FlatState } from "./flatmates";
import { type FundId, fundById, fundNav, holdingValue, unitsFor } from "./funds";
import { type GoldHolding, goldValue } from "./gold";
import { chargeRent, type Lease, moveOutRefund } from "./housing";
import { type Hustles, NEW_HUSTLES, settleTuition } from "./hustles";
import { type Fd, fdMaturityMonth, fdMaturityValue, fdValueAt, type Sip, sipBuy, sipValue } from "./invest";
import { addMonths, monthsApart, parseMonth } from "./months";
import { appraisalDrama, appraisalNudge, driftManager, newOfficeLife, type OfficeLife } from "./office-life";
import { INVERTER_PRICE, RO_PRICE } from "./power";

/**
 * A Life's money-and-life state beyond the bank balance: the home, gadgets, savings, the card,
 * the career and the family. Stored as one JSON document per Life and changed only by pure
 * functions; the Worker saves it together with the balance moves in one atomic batch.
 */

export type Notice = { id: string; month: MonthKey; kind: NoticeKind; text: string };
export type NoticeKind =
  | "rent"
  | "bills"
  | "sip"
  | "card"
  | "fd"
  | "career"
  | "family"
  | "power"
  | "home"
  | "invest"
  | "hustle"
  | "exam";

/** A Job offer to join; `roleId` when it is not an engineering band (the civil services). */
export type Offer = { companyId: string; level: string; title: string; ctc: number; roleId?: string };

export type Career = {
  /** The month the current level started (for promotion tenure). */
  levelSince: MonthKey | null;
  /** Boss-event goodwill, -3 to +3, reset each appraisal. */
  goodwill: number;
  /** A boss event waiting for an answer. */
  boss: { eventId: string; month: MonthKey } | null;
  /** The last month a boss event came up (at most one a month). */
  bossMonth: MonthKey | null;
  lastAppraisal: (Appraisal & { month: MonthKey }) | null;
  /** Serving notice: the job ends at `endsAt` (real ms). */
  notice: { endsAt: number; companyId: string } | null;
  /** An accepted offer, joining when the notice ends. */
  offer: Offer | null;
  /** Openings already interviewed for (each opening once). */
  interviewed: string[];
};

/**
 * Mol-bhaav at street markets: bachat (rupees saved against the hawkers' first quotes), deals
 * struck, and the best one.
 */
export type Bazaar = { bachat: number; deals: number; best: { item: string; saved: number } | null };

/**
 * Life events counted for the story: appraisals had, promotions won, homes moved into, big buys on
 * EMI, weddings attended and family visits hosted.
 */
export type Milestones = {
  appraisals: number;
  promotions: number;
  moves: number;
  bigBuys: number;
  weddings: number;
  visits: number;
};

/** Rishte: dating, wedding invites answered (by invite id) and family visits (by visit id). */
export type Rishte = {
  dating: DatingState;
  weddings: Record<string, Rsvp>;
  visits: Record<string, VisitState>;
};

/** A seat bought for a match at the Dilli Gate Stadium. */
export type Ticket = { matchId: string; stand: string };

/** Cricket: stadium tickets, and the league matches already watched or attended (for their lift). */
export type CricketState = { tickets: Ticket[]; watched: string[]; attended: string[] };

/** Matches remembered as watched or attended: enough to cover a season's tail. */
export const CRICKET_MEMORY = 12;

export type EconomyState = {
  /** The last game month settled (bills, rent, SIP, card); null until the first. */
  settledThrough: MonthKey | null;
  lease: Lease | null;
  /** When the inverter was bought (real ms), or null. */
  inverterAt: number | null;
  ro: boolean;
  gadgets: string[];
  fds: Fd[];
  /** The Chillar Nifty Index Fund holding (and its SIP), from before there were other funds. */
  sip: Sip | null;
  /** Holdings (and SIPs) in the other funds. */
  funds: Partial<Record<Exclude<FundId, "index">, Sip>>;
  gold: GoldHolding | null;
  /** Tuition, reels and the weekend stall. */
  hustles: Hustles;
  /** UPSC and CAT prep, coaching, attempts and results. */
  exams: Exams;
  /** After a UPSC selection: the offer of appointment, LBSNAA and the posting. */
  civil: CivilState | null;
  card: Card | null;
  career: Career;
  /** Office life: the manager's mood, punches, WFH, lunches, Secret Santa, events. */
  office: OfficeLife;
  family: FamilyState;
  mood: MoodRecord | null;
  /** Street events joined for mood: event id → the game day (`y-m-d`) last joined. */
  moodEvents: Record<string, string>;
  /** The month a summer tanker was last booked. */
  tankerMonth: MonthKey | null;
  /** The flatmates, rota and moments of a shared flat; null when not in one. */
  flat: FlatState | null;
  /** The kitchen at home: the pantry and the cooking skill. */
  kitchen: Kitchen;
  cricket: CricketState;
  /** The road to a driving licence: learner's licences and the booked driving test. */
  rto: RtoState;
  /** The night-only side story "Raat ki Dilli": run progress and the night last tried. */
  horror: HorrorStates;
  inbox: Notice[];
  milestones: Milestones;
  bazaar: Bazaar;
  /** Delhi Passport stamps earned: stamp id → when (real ms). Written once each. */
  passport: Record<string, number>;
  /**
   * The first-day tutorial. A new document starts it; a document from before it existed has it
   * done, and so does an old Life whose document is made late (see the tutorial routes).
   */
  tutorial: Tutorial;
  rishte: Rishte;
};

export const INBOX_LIMIT = 30;

export function newEconomy(): EconomyState {
  return {
    settledThrough: null,
    lease: null,
    inverterAt: null,
    ro: false,
    gadgets: [],
    fds: [],
    sip: null,
    funds: {},
    gold: null,
    hustles: NEW_HUSTLES,
    exams: NEW_EXAMS,
    civil: null,
    card: null,
    career: {
      levelSince: null,
      goodwill: 0,
      boss: null,
      bossMonth: null,
      lastAppraisal: null,
      notice: null,
      offer: null,
      interviewed: [],
    },
    office: newOfficeLife(),
    family: { ...FAMILY_START },
    mood: null,
    moodEvents: {},
    tankerMonth: null,
    flat: null,
    kitchen: newKitchen(),
    cricket: { tickets: [], watched: [], attended: [] },
    rto: newRto(),
    horror: newHorrorStates(),
    inbox: [],
    milestones: { appraisals: 0, promotions: 0, moves: 0, bigBuys: 0, weddings: 0, visits: 0 },
    bazaar: { bachat: 0, deals: 0, best: null },
    passport: {},
    tutorial: TUTORIAL_START,
    rishte: { dating: { ...DATING_START }, weddings: {}, visits: {} },
  };
}

/** Old documents get any fields added since. */
export function normalizeEconomy(raw: Partial<EconomyState> | null | undefined): EconomyState {
  const base = newEconomy();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    career: { ...base.career, ...raw.career },
    office: { ...base.office, ...raw.office },
    family: { ...base.family, ...raw.family },
    flat: raw.flat ?? null,
    kitchen: { ...base.kitchen, ...raw.kitchen },
    cricket: { ...base.cricket, ...raw.cricket },
    rto: { ...base.rto, ...raw.rto },
    horror: normalizeHorror(raw.horror),
    milestones: { ...base.milestones, ...raw.milestones },
    bazaar: { ...base.bazaar, ...raw.bazaar },
    passport: { ...raw.passport },
    tutorial: normalizeTutorial(raw.tutorial),
    funds: { ...raw.funds },
    hustles: {
      tuition: { ...base.hustles.tuition, ...raw.hustles?.tuition },
      reels: { ...base.hustles.reels, ...raw.hustles?.reels },
      stall: { ...base.hustles.stall, ...raw.hustles?.stall },
    },
    exams: {
      ...base.exams,
      ...raw.exams,
      upsc: { ...base.exams.upsc, ...raw.exams?.upsc },
      cat: { ...base.exams.cat, ...raw.exams?.cat },
    },
    rishte: {
      ...base.rishte,
      ...raw.rishte,
      dating: { ...base.rishte.dating, ...raw.rishte?.dating },
    },
  };
}

/** A haggle won: `saved` more bachat, one more deal, and the best one if it beat the record. */
export function addBachat(state: EconomyState, item: string, saved: number): EconomyState {
  const b = state.bazaar;
  const best = !b.best || saved > b.best.saved ? { item, saved } : b.best;
  return { ...state, bazaar: { bachat: b.bachat + Math.max(0, saved), deals: b.deals + 1, best } };
}

/** Adds one to a milestone. */
export function countMilestone(state: EconomyState, key: keyof Milestones): EconomyState {
  return { ...state, milestones: { ...state.milestones, [key]: state.milestones[key] + 1 } };
}

/**
 * The milestones, never less than what older documents (from before they were counted) show:
 * a last appraisal means one was had, a promotion in it one was won, a lease one move.
 */
export function milestonesOf(state: EconomyState): Milestones {
  const m = state.milestones;
  const last = state.career.lastAppraisal;
  return {
    ...m,
    appraisals: Math.max(m.appraisals, last ? 1 : 0),
    promotions: Math.max(m.promotions, last?.promotedTo ? 1 : 0),
    moves: Math.max(m.moves, state.lease ? 1 : 0),
  };
}

/** True when `to` is a higher rung of the ladder than `from` (a switch that is also a promotion). */
export function isStepUp(from: string | null, to: string): boolean {
  if (from === null) return false;
  const rung = (level: string) => CAREER_LADDER.findIndex((r) => r.level === level);
  const a = rung(from);
  const b = rung(to);
  return a >= 0 && b > a;
}

export function notify(state: EconomyState, notice: Omit<Notice, "id">): EconomyState {
  const id = `${notice.month}:${notice.kind}:${state.inbox.length}:${notice.text.length}`;
  return { ...state, inbox: [{ ...notice, id }, ...state.inbox].slice(0, INBOX_LIMIT) };
}

/** A fund's holding: the index fund lives in `sip`, the others in `funds`. */
export function holdingOf(state: EconomyState, id: FundId): Sip | null {
  return id === "index" ? state.sip : (state.funds[id] ?? null);
}

export function withHolding(state: EconomyState, id: FundId, holding: Sip | null): EconomyState {
  if (id === "index") return { ...state, sip: holding };
  const funds = { ...state.funds };
  if (holding) funds[id] = holding;
  else delete funds[id];
  return { ...state, funds };
}

/** Every fund holding the Life has, the index fund first. */
export function holdings(state: EconomyState): { id: FundId; holding: Sip }[] {
  const out: { id: FundId; holding: Sip }[] = [];
  if (state.sip) out.push({ id: "index", holding: state.sip });
  for (const [id, holding] of Object.entries(state.funds)) if (holding) out.push({ id: id as FundId, holding });
  return out;
}

/** Funds and gold, valued at `month`'s prices. */
export function portfolioValue(state: EconomyState, month: MonthKey): number {
  return holdings(state).reduce((n, h) => n + holdingValue(h.holding, h.id, month), 0) + goldValue(state.gold, month);
}

/** A money move: positive in, negative out, with the line the UPI history shows. */
export type Move = { amount: number; note: string };

export type SettleContext = {
  playerId: string;
  /** The month that just ended. */
  month: MonthKey;
  balance: number;
  job: { companyId: string; level: string; ctc: number; title: string } | null;
  company: Company | null;
  /** Attendance and work for the review year, given only when `month` is March. */
  review: ReviewInput | null;
};

export type Settled = {
  state: EconomyState;
  moves: Move[];
  /** April's letter, to write into the Job. */
  appraisal: Appraisal | null;
  /** Thrown out: the Player is back in a basic single room. */
  evicted: boolean;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Settles one ended game month, in order: FDs maturing, next month's rent (with renewal and
 * missed-rent warnings), this month's bills, the SIP, the card statement, and in March the
 * appraisal. Balance checks run on a running balance so the moves can be applied as they are.
 */
export function settleMonth(input: EconomyState, ctx: SettleContext): Settled {
  let state = input;
  let balance = ctx.balance;
  const moves: Move[] = [];
  const next = addMonths(ctx.month, 1);
  const move = (amount: number, note: string) => {
    if (amount === 0) return;
    moves.push({ amount, note });
    balance += amount;
  };
  const say = (kind: NoticeKind, text: string) => {
    state = notify(state, { month: ctx.month, kind, text });
  };

  // FDs that mature by the start of next month pay out.
  const matured = state.fds.filter((fd) => fdMaturityMonth(fd) <= next);
  for (const fd of matured) {
    const value = fdMaturityValue(fd);
    move(value, `Bharosa Bank FD matured (${fd.term} months)`);
    say("fd", `FD of ${rupees(fd.principal)} matured: ${rupees(value)} credited.`);
  }
  if (matured.length > 0) state = { ...state, fds: state.fds.filter((fd) => !matured.includes(fd)) };

  // This month's bills, for a flat.
  let evicted = false;
  if (state.lease) {
    const bills = monthBills(state.lease, ctx.month, { inverter: state.inverterAt !== null, ro: state.ro });
    // In a shared flat one flatmate pays the bijli board and the others pay them back on UPI.
    const mates = state.flat?.mates ?? [];
    const payer = mates[0]?.name;
    if (bills.electricity) {
      const e = bills.electricity;
      if (e.share > 0)
        move(
          -e.share,
          payer
            ? `Bijli split to ${payer} on UPI (1/${mates.length + 1}, ${e.units} units)`
            : `Bijli bill (${e.units} units)`,
        );
      if (payer)
        say(
          "bills",
          `PhonePaisa: ${payer} ne flat ka hisaab bheja. Rent ${rupees(state.lease.rent)} each, bijli ${rupees(e.share)} each. Paid.`,
        );
      say(
        "bills",
        e.freeScheme
          ? `Bijli: ${e.units} units, ₹0 to pay. Delhi's 200 free units, thank you very much.`
          : `Bijli: ${e.units} units, ${rupees(e.share)}${e.subsidy > 0 ? ` after ${rupees(e.subsidy)} subsidy` : ""}.`,
      );
    }
    if (bills.water > 0) move(-bills.water, "Paani ke can (20 L x 15)");

    // Next month's rent.
    const rent = chargeRent(state.lease, next, balance);
    if (rent.renewed) say("rent", `Agreement renewed for 11 months. New rent ${rupees(rent.lease.rent)} (+10%).`);
    if (rent.paid > 0)
      move(
        -rent.paid,
        `${payer ? "Rent share" : "Rent"} to landlord (${parseMonth(next).month}/${parseMonth(next).year})`,
      );
    if (rent.status === "warning") say("rent", "Landlord: 'Rent nahi aaya beta. Is baar chalo, agli baar time pe.'");
    if (rent.status === "final-notice")
      say("rent", `Final notice: ${rupees(rent.lease.arrears)} due. One more miss and the room goes.`);
    if (rent.status === "evicted") {
      const out = moveOutRefund(rent.lease, next);
      if (out.refund > 0) move(out.refund, "Deposit back, after the landlord's cuts");
      say("home", "Evicted. The deposit covered the dues; you are back in a basic single room.");
      state = { ...state, lease: null };
      evicted = true;
    } else {
      state = { ...state, lease: rent.lease };
    }
  }

  // The SIP buys at this month's NAV, if there is money for it.
  if (state.sip?.active) {
    if (balance >= state.sip.monthly) {
      move(-state.sip.monthly, "SIP: Chillar Nifty Index Fund");
      state = { ...state, sip: sipBuy(state.sip, ctx.month) };
    } else {
      say("sip", "SIP bounced: not enough balance. The fund will try again next month.");
    }
  }
  // …and the other funds' SIPs, the same way.
  for (const { id, holding } of holdings(state)) {
    if (id === "index" || !holding.active) continue;
    const name = fundById(id)?.name ?? id;
    if (balance >= holding.monthly) {
      move(-holding.monthly, `SIP: ${name}`);
      const units = unitsFor(holding.monthly, fundNav(id, ctx.month));
      state = withHolding(state, id, {
        ...holding,
        units: Math.round((holding.units + units) * 10_000) / 10_000,
        invested: holding.invested + holding.monthly,
      });
    } else {
      say("sip", `SIP in ${name} bounced: not enough balance. It will try again next month.`);
    }
  }

  // The month's returns settle: funds and gold move to next month's prices.
  const before = portfolioValue(state, ctx.month);
  if (before > 0) {
    const after = portfolioValue(state, next);
    const pct = Math.round(((after - before) / before) * 1000) / 10;
    say(
      "invest",
      `Ugao: funds and gold ${pct >= 0 ? "up" : "down"} ${Math.abs(pct)}% this month, now ${rupees(after)}.${pct < -3 ? " Markets breathe out too. Stay invested." : ""}`,
    );
  }

  // The card's statement.
  if (state.card) {
    const s = statement(state.card);
    state = { ...state, card: s.card };
    if (s.total > 0)
      say(
        "card",
        `Udhaar card bill: ${rupees(s.total)}, minimum ${rupees(s.minDue)}${s.interest > 0 ? `, incl. ${rupees(s.interest)} interest` : ""}${s.lateFee > 0 ? ` and a ${rupees(s.lateFee)} late fee` : ""}.`,
      );
  }

  // Tuition fees for the month's evening classes, and what the parents decided.
  const tuition = settleTuition(state.hustles.tuition, ctx.playerId);
  for (const fee of tuition.fees) move(fee.amount, fee.note);
  for (const text of tuition.notes) say("hustle", text);
  state = { ...state, hustles: { ...state.hustles, tuition: tuition.tuition } };

  // The library seat renews for next month, if there is money for it.
  if (state.exams.library === ctx.month) {
    if (balance >= LIBRARY.monthly) {
      move(-LIBRARY.monthly, `${LIBRARY.name}: seat for ${parseMonth(next).month}/${parseMonth(next).year}`);
      state = { ...state, exams: { ...state.exams, library: next } };
    } else {
      say("exam", "Library seat lapsed: the fee bounced. Your locker is waiting when you're ready.");
      state = { ...state, exams: { ...state.exams, library: null } };
    }
  }

  // Exams sat or results out this month.
  for (const track of TRACKS) {
    const r = settleExam(track, state.exams[track], ctx.playerId, ctx.month);
    if (r.text) say("exam", r.text);
    state = { ...state, exams: { ...state.exams, [track]: r.track } };
    if (track === "upsc" && r.result?.cleared && r.result.rank) {
      const service = serviceFor(r.result.rank);
      state = { ...state, civil: civilOffer(service, r.result.rank, r.result.year) };
      say(
        "career",
        `Offer of appointment: ${SERVICES[service].name}, Pay Level 10. Join from Taiyari, and the Foundation Course at LBSNAA, Mussoorie begins.`,
      );
    }
  }

  // March ends: April's appraisal letter, with the manager's mood and the self-review in it.
  let appraisal: Appraisal | null = null;
  if (parseMonth(ctx.month).month === 3 && ctx.job && ctx.company && ctx.review) {
    const since = state.career.levelSince ?? ctx.month;
    const monthsAtLevel = Math.max(0, monthsApart(since, next));
    const year = parseMonth(ctx.month).year;
    const nudge = appraisalNudge(state.office, year);
    appraisal = appraise(
      ctx.job,
      ctx.company,
      { ...ctx.review, goodwill: state.career.goodwill, nudge },
      monthsAtLevel,
    );
    const a = appraisal;
    const self = state.office.selfReview?.year === year ? state.office.selfReview.rating : null;
    const drama = appraisalDrama(self, a.rating, a.hike, `${ctx.playerId}:${ctx.month}`);
    say(
      "career",
      a.promotedTo
        ? `Appraisal: rated ${a.rating}/5. Promoted to ${a.title}! New CTC ${rupees(a.newCtc)}.`
        : `Appraisal: rated ${a.rating}/5. ${a.hike > 0 ? `Hike ${Math.round(a.hike * 100)}%, new CTC ${rupees(a.newCtc)}.` : "No hike this year. Chai pe charcha with HR?"}`,
    );
    state = {
      ...state,
      office: { ...state.office, letter: { month: next, drama } },
      career: {
        ...state.career,
        goodwill: 0,
        lastAppraisal: { ...a, month: next },
        levelSince: a.promotedTo ? next : state.career.levelSince,
      },
    };
    state = countMilestone(state, "appraisals");
    if (a.promotedTo) state = countMilestone(state, "promotions");
  }

  // Managers forget, a little: their mood drifts back toward normal each month.
  if (ctx.job) state = { ...state, office: driftManager(state.office, next) };

  return { state: { ...state, settledThrough: ctx.month }, moves, appraisal, evicted };
}

export type NetWorth = {
  bank: number;
  fds: number;
  sip: number;
  /** The other funds and gold. */
  funds: number;
  gold: number;
  deposit: number;
  cardOwed: number;
  rentArrears: number;
  total: number;
};

export function netWorth(state: EconomyState, bank: number, month: MonthKey): NetWorth {
  const fds = state.fds.reduce((n, fd) => n + fdValueAt(fd, month), 0);
  const sip = state.sip ? sipValue(state.sip, month) : 0;
  const funds = holdings(state)
    .filter((h) => h.id !== "index")
    .reduce((n, h) => n + holdingValue(h.holding, h.id, month), 0);
  const gold = goldValue(state.gold, month);
  const deposit = state.lease?.deposit ?? 0;
  const owed = state.card ? cardOwed(state.card) : 0;
  const rentArrears = state.lease?.arrears ?? 0;
  return {
    bank,
    fds,
    sip,
    funds,
    gold,
    deposit,
    cardOwed: owed,
    rentArrears,
    total: bank + fds + sip + funds + gold + deposit - owed - rentArrears,
  };
}

/** Big buys from the Bijli-Ghar store: pay by UPI or the card, or on EMI. */
export type Purchase = { id: string; label: string; price: number; emiMonths: readonly number[] };

export const PURCHASES: readonly Purchase[] = [
  { id: "inverter", label: "Inverter + 150Ah battery (Roshni 900VA)", price: INVERTER_PRICE, emiMonths: [6] },
  { id: "ro", label: "RO water purifier (Shuddh Jal Pro)", price: RO_PRICE, emiMonths: [6] },
  { id: "phone", label: "Jhakaas 5G phone (battery finally > 14%)", price: 24_999, emiMonths: [6, 12] },
];

export function purchase(id: string): Purchase | undefined {
  return PURCHASES.find((p) => p.id === id);
}
