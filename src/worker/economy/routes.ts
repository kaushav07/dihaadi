import type { SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, realToGame } from "../../shared/clock";
import { companies, employerById } from "../../shared/companies";
import { tankerCost } from "../../shared/economy/bills";
import {
  BOSS_EVENTS,
  interviewQuestions,
  offerCtc,
  openingsFor,
  scoreInterview,
  switchHike,
} from "../../shared/economy/career";
import { declineService, joinService } from "../../shared/economy/civil-services";
import {
  addEmi,
  canSpend,
  emiMonthly,
  newCard,
  payableNow,
  pay as payCard,
  spendOn,
} from "../../shared/economy/credit-card";
import {
  canRegister,
  EXAM_FEES,
  instituteById,
  LIBRARY,
  mbaTier,
  mockPercentile,
  SITTINGS_PER_DAY,
  STUDY,
  studied,
  type Track,
  UPSC_MAX_ATTEMPTS,
} from "../../shared/economy/exams";
import {
  addMood,
  answerCall,
  callBack,
  FREE_REPLY_ID,
  FREE_REPLY_MAX,
  FREE_REPLY_MOOD,
  missCall,
  moodAt,
  REPLIES,
  ringingAt,
  SEND_HOME_AMOUNTS,
  sendHomeMood,
} from "../../shared/economy/family";
import { buyFund, FUND_IDS, fundById, holdingValue, LUMP_MIN } from "../../shared/economy/funds";
import {
  buybackValue,
  type CoinGrams,
  coinPrice,
  DIGITAL_MIN,
  digitalGrams,
  EMPTY_GOLD,
  GOLD_DAY_NAMES,
  goldDayOn,
  SHAGUN_MOOD,
} from "../../shared/economy/gold";
import { housingOption, moveInCost, moveOutRefund, newLease } from "../../shared/economy/housing";
import {
  dayKey,
  marketAt,
  nextStudent,
  REEL_ENERGY,
  runStall,
  STALL_ENERGY,
  STOCK_MAX,
  shootReel,
  spotAt,
  stallHour,
  stallItem,
  TUITION,
  tuitionHour,
} from "../../shared/economy/hustles";
import {
  FD_MIN,
  FD_RATES,
  type Fd,
  type FdTerm,
  fdBreakValue,
  navOf,
  SIP_MIN,
  sipValue,
} from "../../shared/economy/invest";
import { joinEvent, petAnimal } from "../../shared/economy/mood";
import {
  countMilestone,
  type EconomyState,
  holdingOf,
  type Move,
  notify,
  purchase,
  withHolding,
} from "../../shared/economy/state";
import { addGameDays, gameDateKey, gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { eat, NEEDS_START, type Needs } from "../../shared/needs";
import { isStreetEventId } from "../../shared/seasons/events";
import { worldDay } from "../../shared/seasons/today";
import type { LocationView } from "../../shared/travel";
import { placeKey } from "../../shared/travel";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import type { JobRow } from "../db/schema";
import { learningStore, type NewSitting } from "../learning/store";
import { type LifeView, lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { needsNow } from "../shop/needs-now";
import { needsWrite } from "../shop/store";
import { cricketRoutes } from "./cricket-routes";
import { flatRoutes } from "./flat-routes";
import { horrorRoutes } from "./horror-routes";
import { kitchenRoutes } from "./kitchen-routes";
import { rishteRoutes } from "./rishte";
import { rtoRoutes } from "./rto-routes";
import { type Extra, economyStore, type Loaded } from "./store";
import { syncEconomy } from "./sync";
import { economyView, moodView, tankerDue } from "./view";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const MoveBody = z.object({ optionId: z.string().min(1).max(60) });
const BuyBody = z.object({
  itemId: z.string().min(1).max(40),
  pay: z.enum(["upi", "card", "emi"]),
  months: z.number().int().optional(),
});
const FdBody = z.object({
  amount: z.number().int().min(FD_MIN).max(10_000_000),
  term: z.union([z.literal(6), z.literal(12), z.literal(24), z.literal(36)]),
});
const SipBody = z.object({ monthly: z.number().int().min(0).max(1_000_000) });
const FundId = z.enum(FUND_IDS);
const FundSipBody = z.object({ fundId: FundId, monthly: z.number().int().min(0).max(1_000_000) });
const LumpBody = z.object({ fundId: FundId, amount: z.number().int().min(LUMP_MIN).max(10_000_000) });
const FundBody = z.object({ fundId: FundId });
const DigitalGoldBody = z.object({ amount: z.number().int().min(DIGITAL_MIN).max(5_000_000) });
const CoinBody = z.object({
  grams: z.union([z.literal(1), z.literal(2), z.literal(5), z.literal(10)]),
});
const SellGoldBody = z.object({ kind: z.enum(["digital", "coins"]) });
const StudentBody = z.object({ studentId: z.string().min(1).max(20) });
const StockBody = z.object({ itemId: z.string().min(1).max(20), qty: z.number().int().min(1).max(100) });
const TrackBody = z.object({ track: z.enum(["upsc", "cat"]) });
const EnrolBody = z.object({ instituteId: z.string().min(1).max(40) });
const StudyBody = z.object({ track: z.enum(["upsc", "cat"]), mode: z.enum(["home", "library", "class", "mock"]) });
const AmountBody = z.object({ amount: z.number().int().positive().max(10_000_000) });
const ChoiceBody = z.object({ choice: z.string().min(1).max(40) });
const InterviewBody = z.object({
  openingId: z.string().min(1).max(80),
  answers: z.array(z.number().int().min(0).max(5)).max(10),
});
const ReplyBody = z.object({
  reply: z.string().min(1).max(20),
  text: z.string().trim().min(1).max(FREE_REPLY_MAX).optional(),
});
const MoodEventBody = z.object({ event: z.string().min(1).max(20) });
const AnimalBody = z.object({
  animal: z.enum(["dog", "cat", "cow", "pigeon", "monkey"]),
  act: z.enum(["pet", "feed"]),
  /** Which one of that kind in the street (the client counts them in street order). */
  n: z.number().int().min(0).max(15),
});
/** World Clock minutes into the next hour that joining the last hour's event still counts. */
const EVENT_GRACE_MINUTES = 30;

/** What every economy change starts from: the Life, the Job, where the Player is, and the synced document. */
export type EconomyContext = Loaded & {
  balance: number;
  life: LifeView;
  job: JobRow | null;
  here: LocationView;
};

export type Decision =
  | {
      state: EconomyState;
      moves?: Move[];
      need?: number;
      extra?: Extra;
      /** Needs after the change (Energy spent), written in the same batch. */
      needs?: Needs;
      /** A study sitting to open in the same batch, only if no other sitting is open. */
      sitting?: NewSitting;
      /** A further condition the save needs (another table's row still in the right state). */
      require?: SQL;
      result?: Record<string, unknown>;
    }
  | { error: string; status: 402 | 404 | 409; extra?: Record<string, unknown> };

export type Decide = (input: {
  body: unknown;
  state: EconomyState;
  balance: number;
  ctx: EconomyContext;
  now: number;
  month: string;
  playerId: string;
  db: Db;
  /** Needs right now (Energy and Bhookh), read when `opts.needs` is set. */
  needs: Needs;
}) => Decision | Promise<Decision>;

/** Registers `POST path`: parse the body, sync, decide, then commit atomically and answer with the view. */
export type ChangeFn = (
  path: string,
  schema: z.ZodTypeAny | null,
  decide: Decide,
  opts?: { needs?: boolean; sitting?: boolean },
) => void;

/** Names the flat, kitchen, cricket and RTO routes use for the same change contract. */
export type EconomyCtx = EconomyContext;
export type ChangeInput = Parameters<Decide>[0];
export type ChangeOut = Decision;
export type Change = ChangeFn;

/**
 * The money and life layer: housing, bills, inverter and RO, FDs, SIP, the Udhaar card,
 * appraisals and switching jobs, and family calls. Every route first syncs the economy (months
 * that ended are settled lazily), then makes its change as one revision-guarded atomic batch.
 */
export function economyRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  async function context(db: Db, playerId: string, now: number): Promise<EconomyContext | null> {
    const life = await lifeStore(db).get(playerId);
    if (!life) return null;
    const synced = await syncEconomy(db, playerId, now);
    const [job, here] = await Promise.all([economyStore(db).job(playerId), locationStore(db).get(playerId, now)]);
    return { life, job, here, ...synced };
  }

  async function respond(db: Db, playerId: string, now: number, extra: Record<string, unknown> = {}) {
    const ctx = await context(db, playerId, now);
    if (!ctx) return null;
    return {
      ...economyView({
        playerId,
        state: ctx.state,
        balance: ctx.balance,
        cityId: ctx.life.cityId,
        job: ctx.job,
        now,
        place: ctx.here.trip ? null : placeKey(ctx.here.place),
        lifeStarted: ctx.life.createdAt.getTime(),
      }),
      ...extra,
    };
  }

  /**
   * Runs a change: `decide` gets the synced state and returns the new state, the money moves,
   * how much balance it needs, and any extra statements; or an error. Commits atomically.
   */
  const change: ChangeFn = (path, schema, decide, opts = {}) => {
    app.post(path, async (c) => {
      let body: unknown = {};
      if (schema) {
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
        body = parsed.data;
      }
      const playerId = c.get("playerId");
      const db = deps.db(c.env);
      const now = deps.now();
      if (opts.sitting) {
        // One sitting at a time: one whose time is up is closed first (a course's level added).
        const learning = learningStore(db);
        const open = await learning.open(playerId);
        if (open && open.endsAt.getTime() > now) return c.json({ error: "busy", endsAt: open.endsAt.getTime() }, 409);
        if (open) await learning.finish(open, now);
      }
      const ctx = await context(db, playerId, now);
      if (!ctx) return c.json({ error: "no_life" }, 404);
      const month = gameMonthKey(gameMonthOf(now));
      const needs = opts.needs ? await needsNow(db, playerId, now) : NEEDS_START;
      const out = await decide({ body, state: ctx.state, balance: ctx.balance, ctx, now, month, playerId, db, needs });
      if ("error" in out) return c.json({ error: out.error, ...out.extra }, out.status);
      const moves = out.moves ?? [];
      const spent = -moves.reduce((n, m) => n + Math.min(0, m.amount), 0);
      const need = out.need ?? spent;
      if (need > ctx.balance) return c.json({ error: "insufficient_funds", price: need }, 402);
      const { needs: needsAfter, sitting } = out;
      const extra: Extra = (g) => [
        ...(out.extra?.(g) ?? []),
        ...(needsAfter ? [needsWrite(db, playerId, needsAfter, now, g)] : []),
        ...(sitting ? [learningStore(db).examSitting(sitting, g)] : []),
      ];
      const after = await economyStore(db).commit(playerId, ctx.rev, out.state, moves, {
        need,
        extra,
        require: sitting ? learningStore(db).noneOpen(playerId) : out.require,
      });
      if (after === null) return c.json({ error: "try_again" }, 409);
      return c.json((await respond(db, playerId, now, out.result ?? {})) ?? {}, 201);
    });
  };

  app.get("/", async (c) => {
    const playerId = c.get("playerId");
    const view = await respond(deps.db(c.env), playerId, deps.now());
    if (!view) return c.json({ error: "no_life" }, 404);
    return c.json(view);
  });

  app.get("/upi", async (c) => {
    const before = Number(c.req.query("before"));
    const rows = await economyStore(deps.db(c.env)).txns(
      c.get("playerId"),
      Number.isFinite(before) && before > 0 ? before : null,
    );
    return c.json({
      txns: rows.map((r) => ({
        id: r.id,
        amount: r.amount,
        balanceAfter: r.balanceAfter,
        note: r.note,
        at: r.at.getTime(),
        card: r.card,
      })),
    });
  });

  // ---- Housing ----

  change("/home/move", MoveBody, ({ body, state, month, playerId, now, db }) => {
    const option = housingOption((body as z.infer<typeof MoveBody>).optionId);
    if (!option) return { error: "unknown_home", status: 404 };
    if (state.lease?.optionId === option.id) return { error: "already_here", status: 409 };
    const cost = moveInCost(option);
    const moves: Move[] = [];
    let s = state;
    if (state.lease) {
      const out = moveOutRefund(state.lease, month);
      if (out.refund > 0) moves.push({ amount: out.refund, note: "Old deposit back (after painting & cleaning)" });
      s = notify(s, {
        month,
        kind: "home",
        text: `Moved out. Deposit ${rupees(out.deposit)}, back ${rupees(out.refund)}.`,
      });
    }
    if (cost.broker > 0) moves.push({ amount: -cost.broker, note: "Broker fee (one month's rent)" });
    moves.push({ amount: -cost.deposit, note: "Security deposit" });
    moves.push({ amount: -cost.rent, note: "First month's rent" });
    const net = -moves.reduce((n, m) => n + m.amount, 0);
    s = notify(
      { ...s, lease: newLease(option, month), tankerMonth: null },
      { month, kind: "home", text: `Moved into ${option.name}. 11-month agreement signed on a ₹100 stamp paper.` },
    );
    s = countMilestone({ ...s, mood: addMood(s.mood, 5, now) }, "moves");
    return {
      state: s,
      moves,
      need: Math.max(0, net),
      extra: (g) => [economyStore(db).moveHome(playerId, g, { cityId: option.cityId, areaId: option.areaId })],
    };
  });

  change("/home/pay-rent", null, ({ state, month }) => {
    const lease = state.lease;
    if (!lease || lease.arrears <= 0) return { error: "nothing_due", status: 409 };
    return {
      state: notify(
        { ...state, lease: { ...lease, arrears: 0, missed: 0 } },
        { month, kind: "rent", text: "Dues cleared. Landlord uncle smiles for the first time." },
      ),
      moves: [{ amount: -lease.arrears, note: "Rent dues to landlord" }],
    };
  });

  change("/home/tanker", null, ({ state, month, now }) => {
    if (!tankerDue(state, month) || !state.lease) return { error: "no_tanker_needed", status: 409 };
    const cost = tankerCost(state.lease.kind);
    return {
      state: notify(
        { ...state, tankerMonth: month, mood: addMood(state.mood, 3, now) },
        { month, kind: "home", text: "Tanker came at 6 am. The whole building cheered. Buckets filled." },
      ),
      moves: [{ amount: -cost, note: "Water tanker (paani ki killat)" }],
    };
  });

  change("/buy", BuyBody, ({ body, state, month, now, playerId, db }) => {
    const b = body as z.infer<typeof BuyBody>;
    const item = purchase(b.itemId);
    if (!item) return { error: "unknown_item", status: 404 };
    const owned =
      item.id === "inverter"
        ? state.inverterAt !== null
        : item.id === "ro"
          ? state.ro
          : state.gadgets.includes(item.id);
    if (owned) return { error: "already_owned", status: 409 };
    let s: EconomyState = {
      ...state,
      inverterAt: item.id === "inverter" ? now : state.inverterAt,
      ro: item.id === "ro" ? true : state.ro,
      gadgets: item.id === "inverter" || item.id === "ro" ? state.gadgets : [...state.gadgets, item.id],
    };
    s = notify(s, { month, kind: "home", text: `Bought: ${item.label}.` });
    if (b.pay === "upi") return { state: s, moves: [{ amount: -item.price, note: item.label }] };
    if (!state.card) return { error: "no_card", status: 409 };
    if (!canSpend(state.card, item.price)) return { error: "over_limit", status: 402 };
    if (b.pay === "card") {
      const card = spendOn(state.card, { label: item.label, amount: item.price, month }) ?? state.card;
      return {
        state: { ...s, card },
        extra: (g) => [economyStore(db).cardTxn(playerId, g, item.price, `Udhaar card: ${item.label}`, now)],
      };
    }
    const months = b.months ?? item.emiMonths[0] ?? 6;
    if (!item.emiMonths.includes(months)) return { error: "bad_emi_term", status: 409 };
    // The UPI history gets a card-flagged line too (the bank balance stays as it is), so the buy
    // shows where every other buy does, not only on the card tab.
    const note = `EMI shuru: ${item.label} (${rupees(emiMonthly(item.price, months))}/month × ${months})`;
    return {
      state: countMilestone(
        {
          ...s,
          card: addEmi(state.card, { id: `${item.id}:${month}`, label: item.label, price: item.price, months }),
        },
        "bigBuys",
      ),
      extra: (g) => [economyStore(db).cardTxn(playerId, g, item.price, note, now)],
    };
  });

  // ---- Savings ----

  change("/fd", FdBody, ({ body, state, month }) => {
    const b = body as z.infer<typeof FdBody>;
    if (state.fds.length >= 5) return { error: "too_many_fds", status: 409 };
    // Unique among the open FDs: after one is broken the count repeats, so skip ids still in use.
    let n = state.fds.length;
    while (state.fds.some((f) => f.id === `fd-${month}-${n}-${b.amount}`)) n++;
    const fd: Fd = {
      id: `fd-${month}-${n}-${b.amount}`,
      principal: b.amount,
      rate: FD_RATES[b.term as FdTerm],
      term: b.term as FdTerm,
      startMonth: month,
    };
    return {
      state: notify(
        { ...state, fds: [...state.fds, fd] },
        { month, kind: "fd", text: `FD booked: ${rupees(b.amount)} for ${b.term} months at ${fd.rate}%.` },
      ),
      moves: [{ amount: -b.amount, note: `Bharosa Bank FD (${b.term} months)` }],
    };
  });

  app.post("/fd/:id/break", async (c) => {
    const id = c.req.param("id");
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const ctx = await context(db, playerId, now);
    if (!ctx) return c.json({ error: "no_life" }, 404);
    const fd = ctx.state.fds.find((f) => f.id === id);
    if (!fd) return c.json({ error: "not_found" }, 404);
    const month = gameMonthKey(gameMonthOf(now));
    const value = fdBreakValue(fd, month);
    const state = notify(
      // Only this one FD, even if an older state holds two with the same id.
      { ...ctx.state, fds: ctx.state.fds.filter((f) => f !== fd) },
      { month, kind: "fd", text: `FD broken early: ${rupees(value)} back (1% penalty).` },
    );
    const after = await economyStore(db).commit(playerId, ctx.rev, state, [{ amount: value, note: "FD broken early" }]);
    if (after === null) return c.json({ error: "try_again" }, 409);
    return c.json(await respond(db, playerId, now), 201);
  });

  change("/sip", SipBody, ({ body, state, month }) => {
    const { monthly } = body as z.infer<typeof SipBody>;
    if (monthly > 0 && monthly < SIP_MIN) return { error: "sip_too_small", status: 409 };
    const sip = state.sip ?? { monthly: 0, units: 0, invested: 0, active: false };
    return {
      state: notify(
        { ...state, sip: { ...sip, monthly: monthly || sip.monthly, active: monthly > 0 } },
        {
          month,
          kind: "sip",
          text:
            monthly > 0 ? `SIP set: ${rupees(monthly)} a month, on the 1st.` : "SIP paused. The units stay invested.",
        },
      ),
    };
  });

  change("/sip/redeem", null, ({ state, month }) => {
    if (!state.sip || state.sip.units <= 0) return { error: "nothing_to_redeem", status: 409 };
    const value = sipValue(state.sip, month);
    return {
      state: notify(
        { ...state, sip: null },
        { month, kind: "sip", text: `Redeemed ${state.sip.units} units at NAV ${navOf(month)}: ${rupees(value)}.` },
      ),
      moves: [{ amount: value, note: "SIP redeemed (Chillar Nifty)" }],
    };
  });

  // ---- Ugao: funds and gold ----

  change("/funds/sip", FundSipBody, ({ body, state, month }) => {
    const { fundId, monthly } = body as z.infer<typeof FundSipBody>;
    if (monthly > 0 && monthly < SIP_MIN) return { error: "sip_too_small", status: 409 };
    const fund = fundById(fundId);
    const h = holdingOf(state, fundId) ?? { monthly: 0, units: 0, invested: 0, active: false };
    if (monthly === 0 && !h.active) return { error: "no_sip", status: 409 };
    return {
      state: notify(withHolding(state, fundId, { ...h, monthly: monthly || h.monthly, active: monthly > 0 }), {
        month,
        kind: "sip",
        text:
          monthly > 0
            ? `SIP set: ${rupees(monthly)} a month in ${fund?.name}, on the 1st.`
            : `SIP in ${fund?.name} paused. The units stay invested.`,
      }),
    };
  });

  change("/funds/lump", LumpBody, ({ body, state, month }) => {
    const { fundId, amount } = body as z.infer<typeof LumpBody>;
    const fund = fundById(fundId);
    return {
      state: notify(withHolding(state, fundId, buyFund(holdingOf(state, fundId), fundId, amount, month)), {
        month,
        kind: "invest",
        text: `Lump sum: ${rupees(amount)} into ${fund?.name}.`,
      }),
      moves: [{ amount: -amount, note: `Lump sum: ${fund?.name}` }],
    };
  });

  change("/funds/redeem", FundBody, ({ body, state, month }) => {
    const { fundId } = body as z.infer<typeof FundBody>;
    const h = holdingOf(state, fundId);
    if (!h || h.units <= 0) return { error: "nothing_to_redeem", status: 409 };
    const fund = fundById(fundId);
    const value = holdingValue(h, fundId, month);
    const gain = value - h.invested;
    return {
      state: notify(withHolding(state, fundId, null), {
        month,
        kind: "invest",
        text: `Redeemed ${fund?.name}: ${rupees(value)} (${gain >= 0 ? "gain" : "loss"} ${rupees(Math.abs(gain))}). No tax here: the game skips LTCG.`,
      }),
      moves: [{ amount: value, note: `Redeemed: ${fund?.name}` }],
    };
  });

  /** On Dhanteras or Akshaya Tritiya, buying gold is shagun: a small lift. */
  function shagun(state: EconomyState, now: number): EconomyState {
    const t = realToGame(now);
    return goldDayOn(t) ? { ...state, mood: addMood(state.mood, SHAGUN_MOOD, now) } : state;
  }

  change("/gold/digital", DigitalGoldBody, ({ body, state, month, now }) => {
    const { amount } = body as z.infer<typeof DigitalGoldBody>;
    const grams = digitalGrams(amount, month);
    const gold = state.gold ?? EMPTY_GOLD;
    const day = goldDayOn(realToGame(now));
    return {
      state: notify(
        shagun(
          {
            ...state,
            gold: {
              ...gold,
              digital: Math.round((gold.digital + grams) * 10_000) / 10_000,
              invested: gold.invested + amount,
            },
          },
          now,
        ),
        {
          month,
          kind: "invest",
          text: `Bought ${grams.toFixed(4)} g of 24K digital gold for ${rupees(amount)} (incl. 3% GST).${day ? ` ${GOLD_DAY_NAMES[day]} ka shagun!` : ""}`,
        },
      ),
      moves: [{ amount: -amount, note: "Digital gold (24K, Sona Sansaar)" }],
    };
  });

  change("/gold/coin", CoinBody, ({ body, state, month, now }) => {
    const grams = (body as z.infer<typeof CoinBody>).grams as CoinGrams;
    const day = goldDayOn(realToGame(now));
    const price = coinPrice(grams, month, day !== null);
    const gold = state.gold ?? EMPTY_GOLD;
    return {
      state: notify(
        shagun({ ...state, gold: { ...gold, coins: gold.coins + grams, invested: gold.invested + price } }, now),
        {
          month,
          kind: "invest",
          text: day
            ? `${GOLD_DAY_NAMES[day]}: a ${grams} g coin, no making charge. Mummy will be pleased.`
            : `Bought a ${grams} g gold coin for ${rupees(price)}.`,
        },
      ),
      moves: [{ amount: -price, note: `Gold coin ${grams} g (Sona Sansaar)` }],
    };
  });

  change("/gold/sell", SellGoldBody, ({ body, state, month }) => {
    const { kind } = body as z.infer<typeof SellGoldBody>;
    const gold = state.gold;
    const grams = gold ? gold[kind] : 0;
    if (!gold || grams <= 0) return { error: "nothing_to_redeem", status: 409 };
    const value = buybackValue(grams, month);
    // What was put in goes down by the share of grams sold.
    const total = gold.digital + gold.coins;
    const cost = Math.round((gold.invested * grams) / total);
    const left = { ...gold, [kind]: 0, invested: gold.invested - cost };
    return {
      state: notify(
        { ...state, gold: left.digital + left.coins > 0 ? left : null },
        {
          month,
          kind: "invest",
          text: `Sold ${kind === "coins" ? `${grams} g of coins` : `${grams.toFixed(4)} g of digital gold`} for ${rupees(value)}.`,
        },
      ),
      moves: [{ amount: value, note: kind === "coins" ? "Gold coins sold back" : "Digital gold sold" }],
    };
  });

  // ---- Side hustles: tuition, reels, the weekend stall ----

  /** Where the Player stands, as a place key, or null while travelling. */
  const standing = (ctx: { here: { place: Parameters<typeof placeKey>[0]; trip: unknown } }) =>
    ctx.here.trip ? null : placeKey(ctx.here.place);

  /** Spends Energy for a hustle, or says the Player is too tired. */
  const tiring = (needs: Needs, energy: number) =>
    needs.energy < energy ? null : eat(needs, { bhookh: 0, energy: -energy });

  change("/hustle/tuition/take", null, ({ state, playerId, month }) => {
    const t = state.hustles.tuition;
    if (t.students.length >= TUITION.maxStudents) return { error: "batch_full", status: 409 };
    const kid = nextStudent(playerId, t.taken);
    return {
      state: notify(
        {
          ...state,
          hustles: { ...state.hustles, tuition: { ...t, students: [...t.students, kid], taken: t.taken + 1 } },
        },
        {
          month,
          kind: "hustle",
          text: `${kid.name.split(" (")[0]}'s parents agreed: ${kid.subject}, ${rupees(kid.fee)} a month, weekday evenings.`,
        },
      ),
      result: { student: kid },
    };
  });

  change("/hustle/tuition/drop", StudentBody, ({ body, state }) => {
    const { studentId } = body as z.infer<typeof StudentBody>;
    const t = state.hustles.tuition;
    if (!t.students.some((s) => s.id === studentId)) return { error: "not_found", status: 404 };
    return {
      state: {
        ...state,
        hustles: { ...state.hustles, tuition: { ...t, students: t.students.filter((s) => s.id !== studentId) } },
      },
    };
  });

  change(
    "/hustle/tuition/teach",
    null,
    ({ state, ctx, now, needs }) => {
      const t = state.hustles.tuition;
      if (t.students.length === 0) return { error: "no_students", status: 409 };
      if (standing(ctx) !== "home") return { error: "not_at_home", status: 409 };
      const g = realToGame(now);
      if (!tuitionHour(g.weekday, g.hour)) return { error: "not_tuition_time", status: 409 };
      const day = dayKey(g);
      if (t.lastDay === day) return { error: "already_taught", status: 409 };
      const after = tiring(needs, TUITION.energy);
      if (!after) return { error: "too_tired", status: 409 };
      return {
        state: { ...state, hustles: { ...state.hustles, tuition: { ...t, sessions: t.sessions + 1, lastDay: day } } },
        needs: after,
        result: { taught: { sessions: t.sessions + 1, expected: TUITION.expected } },
      };
    },
    { needs: true },
  );

  change(
    "/hustle/reel",
    null,
    ({ state, ctx, now, needs, playerId, month }) => {
      const here = standing(ctx);
      const spot = here ? spotAt(here) : null;
      if (!spot) return { error: "no_spot", status: 409 };
      const day = dayKey(realToGame(now));
      const reels = state.hustles.reels;
      if (reels.lastDay === day) return { error: "already_posted", status: 409 };
      const after = tiring(needs, REEL_ENERGY);
      if (!after) return { error: "too_tired", status: 409 };
      const shot = shootReel(reels, spot, playerId, day);
      let s: EconomyState = { ...state, hustles: { ...state.hustles, reels: shot.reels } };
      for (const d of shot.deals)
        s = notify(s, {
          month,
          kind: "hustle",
          text: `${d.followers.toLocaleString("en-IN")} followers! ${d.brand} wants a reel: ${rupees(d.pay)} paid by UPI.`,
        });
      return {
        state: s,
        needs: after,
        moves: shot.deals.map((d) => ({ amount: d.pay, note: `Brand deal: ${d.brand} (Instaglam reel)` })),
        result: { reel: { spot: spot.name, caption: spot.caption, gained: shot.gained, viral: shot.viral } },
      };
    },
    { needs: true },
  );

  change("/hustle/stall/stock", StockBody, ({ body, state, month }) => {
    const { itemId, qty } = body as z.infer<typeof StockBody>;
    const item = stallItem(itemId);
    if (!item) return { error: "unknown_item", status: 404 };
    const stall = state.hustles.stall;
    const have = stall.stock[item.id] ?? 0;
    if (have + qty > STOCK_MAX) return { error: "too_much_stock", status: 409 };
    return {
      state: notify(
        {
          ...state,
          hustles: { ...state.hustles, stall: { ...stall, stock: { ...stall.stock, [item.id]: have + qty } } },
        },
        { month, kind: "hustle", text: `Sadar Bazaar wholesale: ${qty} × ${item.name} on the way.` },
      ),
      moves: [{ amount: -qty * item.cost, note: `Sadar Bazaar wholesale: ${qty} × ${item.name}` }],
    };
  });

  change(
    "/hustle/stall/run",
    null,
    ({ state, ctx, now, needs, playerId, month }) => {
      const here = standing(ctx);
      const market = here ? marketAt(here) : null;
      if (!market) return { error: "no_market", status: 409 };
      const g = realToGame(now);
      if (!stallHour(g.weekday, g.hour)) return { error: "market_closed", status: 409 };
      const stall = state.hustles.stall;
      if (stall.lastDay === dayKey(g)) return { error: "already_sold", status: 409 };
      if (Object.keys(stall.stock).length === 0) return { error: "no_stock", status: 409 };
      const after = tiring(needs, STALL_ENERGY);
      if (!after) return { error: "too_tired", status: 409 };
      const day = runStall(stall, market, g, playerId);
      const what = day.sold.map((x) => `${x.qty} ${x.id}`).join(", ") || "nothing";
      const moves: Move[] = [{ amount: -market.fee, note: `Stall fee: ${market.name}` }];
      if (day.revenue > 0) moves.push({ amount: day.revenue, note: `Stall sales at ${market.name}: ${what}` });
      return {
        state: notify(
          { ...state, hustles: { ...state.hustles, stall: day.stall } },
          {
            month,
            kind: "hustle",
            text: `A day at ${market.name}: sold ${what} for ${rupees(day.revenue)} (stall fee ${rupees(market.fee)}).`,
          },
        ),
        needs: after,
        moves,
        result: { stall: { market: market.name, sold: day.sold, revenue: day.revenue, fee: market.fee } },
      };
    },
    { needs: true },
  );

  // ---- Exams: UPSC and CAT ----

  const TRACK_NAME: Record<Track, string> = { upsc: "UPSC", cat: "CAT" };
  /** Coaching batches run 8 am to 9 pm, like the Laxmi Nagar institute's. */
  const batchHour = (hour: number) => hour >= 8 && hour < 21;

  change("/exams/enrol", EnrolBody, ({ body, state, ctx, now, month }) => {
    const inst = instituteById((body as z.infer<typeof EnrolBody>).instituteId);
    if (!inst) return { error: "unknown_institute", status: 404 };
    const here = standing(ctx);
    if (!here || !inst.places.includes(here)) return { error: "not_at_institute", status: 409 };
    if (!batchHour(realToGame(now).hour)) return { error: "closed", status: 409 };
    const track = state.exams[inst.track];
    if (track.institute) return { error: "already_enrolled", status: 409 };
    return {
      state: notify(
        { ...state, exams: { ...state.exams, [inst.track]: { ...track, institute: inst.id } } },
        {
          month,
          kind: "exam",
          text: `Enrolled at ${inst.name}, ${inst.where}. ID card, a bag of notes, and a batch of dreamers just like you.`,
        },
      ),
      moves: [{ amount: -inst.fee, note: `${inst.name} (${inst.where}): course fee` }],
    };
  });

  change("/exams/library", null, ({ state, month }) => {
    if (state.exams.library === month) return { error: "already_have_seat", status: 409 };
    return {
      state: notify(
        { ...state, exams: { ...state.exams, library: month } },
        { month, kind: "exam", text: `${LIBRARY.name}: seat booked. AC, silence, and a locker for your notes.` },
      ),
      moves: [{ amount: -LIBRARY.monthly, note: `${LIBRARY.name}: monthly seat` }],
    };
  });

  change("/exams/library/cancel", null, ({ state }) => {
    if (!state.exams.library) return { error: "no_seat", status: 409 };
    return { state: { ...state, exams: { ...state.exams, library: null } } };
  });

  change("/exams/register", TrackBody, ({ body, state, month }) => {
    const { track: id } = body as z.infer<typeof TrackBody>;
    const year = Number(month.slice(0, 4));
    const t = state.exams[id];
    if (!canRegister(id, month)) return { error: "forms_closed", status: 409 };
    if (t.attempt) return { error: "already_registered", status: 409 };
    if (id === "upsc" && t.attempts >= UPSC_MAX_ATTEMPTS) return { error: "no_attempts_left", status: 409 };
    const when = id === "upsc" ? "Prelims at the end of May." : "The exam is in late November.";
    return {
      state: notify(
        { ...state, exams: { ...state.exams, [id]: { ...t, attempt: { year, stage: "registered" } } } },
        { month, kind: "exam", text: `${TRACK_NAME[id]} ${year}: form filled. ${when} All the best!` },
      ),
      moves: [{ amount: -EXAM_FEES[id], note: `${TRACK_NAME[id]} ${year}: exam fee` }],
    };
  });

  change(
    "/exams/study",
    StudyBody,
    ({ body, state, ctx, now, needs, playerId, month }) => {
      const { track: id, mode } = body as z.infer<typeof StudyBody>;
      const t = state.exams[id];
      const here = standing(ctx);
      const g = realToGame(now);
      if (!here) return { error: "in_transit", status: 409 };
      if (mode === "home" || mode === "mock") {
        if (here !== "home") return { error: "not_at_home", status: 409 };
        if (mode === "mock" && id !== "cat") return { error: "no_mocks", status: 409 };
      } else if (mode === "library") {
        if (state.exams.library !== month) return { error: "no_seat", status: 409 };
        if (!(LIBRARY.places as readonly string[]).includes(here)) return { error: "not_at_library", status: 409 };
      } else {
        const inst = t.institute ? instituteById(t.institute) : undefined;
        if (!inst) return { error: "not_enrolled", status: 409 };
        if (!inst.places.includes(here)) return { error: "not_at_institute", status: 409 };
        if (!batchHour(g.hour)) return { error: "closed", status: 409 };
      }
      const day = dayKey(g);
      const today = t.day === day ? t.today : 0;
      if (today >= SITTINGS_PER_DAY) return { error: "studied_enough", status: 409 };
      const kind = STUDY[mode];
      const after = tiring(needs, kind.energy);
      if (!after) return { error: "too_tired", status: 409 };
      const prep = studied(t.prep, kind.gain);
      const mock = mode === "mock" ? mockPercentile(playerId, prep, Math.round(t.prep * 100) + today) : null;
      return {
        state: { ...state, exams: { ...state.exams, [id]: { ...t, prep, day, today: today + 1 } } },
        needs: after,
        moves: kind.fee > 0 ? [{ amount: -kind.fee, note: "CAT mock test (Percentile Point online series)" }] : [],
        sitting: {
          id: crypto.randomUUID(),
          playerId,
          kind: "exam",
          courseId: `${id}:${mode}`,
          skillId: id,
          gain: 0,
          upTo: 0,
          fee: kind.fee,
          startedAt: new Date(now),
          endsAt: new Date(addGameMinutes(now, kind.hours * 60)),
        },
        result: { studied: { track: id, mode, prep, gained: Math.round((prep - t.prep) * 100) / 100, mock } },
      };
    },
    { needs: true, sitting: true },
  );

  // ---- Credit card ----

  change("/card/apply", null, ({ state, ctx, month }) => {
    if (state.card) return { error: "already_have_card", status: 409 };
    if (!ctx.job) return { error: "needs_job", status: 409 };
    const card = newCard(ctx.job.ctc);
    return {
      state: notify(
        { ...state, card },
        {
          month,
          kind: "card",
          text: `Udhaar Platinum approved! Limit ${rupees(card.limit)}. Use responsibly (nobody does).`,
        },
      ),
    };
  });

  change("/card/pay", AmountBody, ({ body, state, month }) => {
    const { amount } = body as z.infer<typeof AmountBody>;
    if (!state.card) return { error: "no_card", status: 409 };
    const due = payableNow(state.card);
    if (due <= 0) return { error: "nothing_due", status: 409 };
    const paid = Math.min(amount, due);
    return {
      state: notify(
        { ...state, card: payCard(state.card, paid) },
        { month, kind: "card", text: `Card payment ${rupees(paid)} received. Thank you for banking with Bharosa.` },
      ),
      moves: [{ amount: -paid, note: "Udhaar card bill payment" }],
    };
  });

  // ---- Career ----

  change("/career/boss", ChoiceBody, ({ body, state, now, month }) => {
    const pending = state.career.boss;
    const event = pending ? BOSS_EVENTS.find((e) => e.id === pending.eventId) : undefined;
    const choice = event?.choices.find((c) => c.id === (body as z.infer<typeof ChoiceBody>).choice);
    if (!event || !choice) return { error: "no_event", status: 409 };
    const goodwill = Math.max(-3, Math.min(3, state.career.goodwill + choice.goodwill));
    return {
      state: notify(
        { ...state, career: { ...state.career, boss: null, goodwill }, mood: addMood(state.mood, choice.mood, now) },
        { month, kind: "career", text: choice.reply },
      ),
      result: { reply: choice.reply },
    };
  });

  change("/career/resign", null, ({ state, ctx, now, month }) => {
    if (!ctx.job) return { error: "no_job", status: 409 };
    if (state.career.notice) return { error: "already_resigned", status: 409 };
    const company = companies.find((c) => c.id === ctx.job?.companyId);
    const days = company?.noticePeriodDays ?? 30;
    const endsAt = addGameDays(now, days);
    return {
      state: notify(
        { ...state, career: { ...state.career, notice: { endsAt, companyId: ctx.job.companyId }, boss: null } },
        {
          month,
          kind: "career",
          text: `Resigned. ${days}-day notice period starts. Manager: 'Let's talk about a counter-offer.'`,
        },
      ),
    };
  });

  app.get("/career/openings", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const ctx = await context(db, playerId, now);
    if (!ctx) return c.json({ error: "no_life" }, 404);
    const month = gameMonthKey(gameMonthOf(now));
    const openings = openingsFor(
      month,
      companies,
      ctx.job && { companyId: ctx.job.companyId, level: ctx.job.level },
      mbaTier(ctx.state.exams.cat.best),
    );
    return c.json({
      month,
      openings: openings.map((o) => ({
        ...o,
        interviewed: ctx.state.career.interviewed.includes(o.id),
        questions: interviewQuestions(playerId, o.id).map(({ id, q, options }) => ({ id, q, options })),
      })),
    });
  });

  change("/career/interview", InterviewBody, ({ body, state, ctx, playerId, month }) => {
    const b = body as z.infer<typeof InterviewBody>;
    const opening = openingsFor(
      month,
      companies,
      ctx.job && { companyId: ctx.job.companyId, level: ctx.job.level },
      mbaTier(state.exams.cat.best),
    ).find((o) => o.id === b.openingId);
    if (!opening) return { error: "opening_closed", status: 404 };
    if (state.career.interviewed.includes(opening.id)) return { error: "already_interviewed", status: 409 };
    const questions = interviewQuestions(playerId, opening.id);
    const correct = scoreInterview(questions, b.answers);
    const hike = switchHike(correct, opening.stretch);
    const interviewed = [opening.id, ...state.career.interviewed].slice(0, 20);
    if (hike === null) {
      return {
        state: { ...state, career: { ...state.career, interviewed } },
        result: { interview: { correct, offer: null, line: "'We will get back to you.' (They will not.)" } },
      };
    }
    const offer = {
      companyId: opening.companyId,
      level: opening.level,
      title: opening.title,
      ctc: offerCtc(opening, ctx.job?.ctc ?? null, hike),
    };
    return {
      state: notify(
        { ...state, career: { ...state.career, interviewed, offer } },
        {
          month,
          kind: "career",
          text: `Offer from ${opening.companyName}: ${opening.title}, ${rupees(offer.ctc)} CTC.`,
        },
      ),
      result: { interview: { correct, offer, line: "HR: 'Congratulations! Please share your last 3 payslips.'" } },
    };
  });

  /** Accepting the offer: join now if jobless, else resign (if not already) and join when notice ends. */
  change("/career/accept", null, ({ state, ctx, now, month, playerId, db }) => {
    const offer = state.career.offer;
    if (!offer) return { error: "no_offer", status: 409 };
    const company = companies.find((c) => c.id === offer.companyId);
    if (!company) return { error: "unknown_company", status: 409 };
    if (ctx.job) {
      if (state.career.notice)
        return {
          state: notify(state, { month, kind: "career", text: `Joining ${company.name} when the notice ends.` }),
        };
      const own = companies.find((c) => c.id === ctx.job?.companyId);
      const endsAt = addGameDays(now, own?.noticePeriodDays ?? 30);
      return {
        state: notify(
          { ...state, career: { ...state.career, notice: { endsAt, companyId: ctx.job.companyId }, boss: null } },
          {
            month,
            kind: "career",
            text: `Accepted ${company.name}. Resigned; joining after ${own?.noticePeriodDays ?? 30} days' notice.`,
          },
        ),
      };
    }
    const job = {
      playerId,
      companyId: company.id,
      roleId: "software-engineer",
      level: offer.level,
      title: offer.title,
      ctc: offer.ctc,
      workSchedule: company.workSchedule,
      startedAt: new Date(now),
      startedGameDate: gameDateKey(now),
    };
    return {
      state: notify(
        { ...state, career: { ...state.career, offer: null, levelSince: month, goodwill: 0 } },
        { month, kind: "career", text: `Joined ${company.name} as ${offer.title}.` },
      ),
      extra: (g) => [economyStore(db).startJob(g, job)],
    };
  });

  // ---- Civil services: the offer of appointment ----

  change("/civil/join", null, ({ state, ctx, now, month, playerId, db }) => {
    const j = joinService(state.civil, now);
    const company = employerById(j?.offer.companyId ?? "");
    if (!j || !company) return { error: "no_offer", status: 409 };
    const job = {
      playerId,
      companyId: company.id,
      roleId: j.offer.roleId,
      level: j.offer.level,
      title: j.offer.title,
      ctc: j.offer.ctc,
      workSchedule: company.workSchedule,
      startedAt: new Date(now),
      startedGameDate: gameDateKey(now),
    };
    const from = placeKey(ctx.here.place);
    const ending = ctx.job;
    return {
      state: notify(
        {
          ...state,
          civil: j.civil,
          career: { ...state.career, offer: null, notice: null, boss: null, levelSince: month, goodwill: 0 },
        },
        {
          month,
          kind: "career",
          text: `Joined the ${j.civil.service} as a probationer. Off to LBSNAA, Mussoorie for the Foundation Course.`,
        },
      ),
      extra: (g) => [
        ...(ending ? economyStore(db).endJob(playerId, g, ending, new Date(now)) : []),
        economyStore(db).startJob(g, job),
        economyStore(db).offMap(playerId, g, from, now, j.civil.trainingUntil ?? now),
      ],
    };
  });

  change("/civil/decline", null, ({ state, month }) => {
    const civil = declineService(state.civil);
    if (!civil) return { error: "no_offer", status: 409 };
    return {
      state: notify(
        { ...state, civil },
        { month, kind: "career", text: "Declined the offer of appointment. The private job stays." },
      ),
    };
  });

  // ---- Family ----

  change("/family/answer", ReplyBody, ({ body, state, playerId, now, month }) => {
    const call = ringingAt(playerId, now);
    if (!call) return { error: "no_call", status: 409 };
    const b = body as z.infer<typeof ReplyBody>;
    const reply =
      b.reply === FREE_REPLY_ID
        ? b.text
          ? { text: b.text, mood: FREE_REPLY_MOOD }
          : undefined
        : REPLIES.find((r) => r.id === b.reply);
    if (!reply) return { error: "bad_reply", status: 409 };
    const r = answerCall(state.family, call.id, reply.mood);
    if (r.mood === 0) return { error: "already_answered", status: 409 };
    return {
      state: notify(
        { ...state, family: r.state, mood: addMood(state.mood, r.mood, now) },
        { month, kind: "family", text: `${call.caller}: "Achha beta, khush raho." ❤️` },
      ),
      result: { call: { caller: call.caller, line: call.line, reply: reply.text } },
    };
  });

  change("/family/decline", null, ({ state, playerId, now, month }) => {
    const call = ringingAt(playerId, now);
    if (!call) return { error: "no_call", status: 409 };
    const r = missCall(state.family, call.id);
    return {
      state: notify(
        { ...state, family: r.state, mood: r.mood ? addMood(state.mood, r.mood, now) : state.mood },
        { month, kind: "family", text: `${call.caller}: "Busy hoge. Baad mein baat karte hain."` },
      ),
    };
  });

  change("/family/call-back", null, ({ state, now, month }) => {
    const r = callBack(state.family);
    return {
      state: notify(
        { ...state, family: r.state, mood: addMood(state.mood, r.mood, now) },
        { month, kind: "family", text: 'Mummy: "Arre, tumne call kiya! Papa, dekho!" ❤️' },
      ),
    };
  });

  // ---- Mood ----

  app.get("/mood", async (c) => {
    const ctx = await context(deps.db(c.env), c.get("playerId"), deps.now());
    if (!ctx) return c.json({ error: "no_life" }, 404);
    return c.json({ mood: moodView(moodAt(ctx.state.mood, deps.now())) });
  });

  /** Joining in a street event (dancing with a baraat): only one really on where the Player stands, once a game day. */
  change("/mood/event", MoodEventBody, ({ body, state, ctx, now }) => {
    const event = (body as z.infer<typeof MoodEventBody>).event;
    if (!isStreetEventId(event)) return { error: "unknown_event", status: 404 };
    if (ctx.here.trip) return { error: "in_transit", status: 409 };
    // The street the client dresses: Home is the home Area's street.
    const street = ctx.here.place.kind === "home" ? `area:${ctx.life.areaId}` : placeKey(ctx.here.place);
    const today = worldDay(street, now);
    // A dance that began just before the hour turned still counts.
    const early = realToGame(now).minute < EVENT_GRACE_MINUTES && today.hour > 0;
    const before = early ? worldDay(street, now, {}, today.hour - 1).event : null;
    if (today.event?.id !== event && before?.id !== event) return { error: "no_event_here", status: 409 };
    const d = today.day;
    const joined = joinEvent(state.mood, state.moodEvents, event, `${d.year}-${d.month}-${d.day}`, now);
    if (!joined) return { error: "already_joined", status: 409 };
    return {
      state: { ...state, mood: joined.mood, moodEvents: joined.log },
      result: { joined: { event, delta: joined.delta } },
    };
  });

  /** Petting a dog or cat, feeding a cow: a small lift, once per animal per game day, where the Player stands. */
  change("/mood/animal", AnimalBody, ({ body, state, ctx, now }) => {
    const { animal, act, n } = body as z.infer<typeof AnimalBody>;
    if (ctx.here.trip) return { error: "in_transit", status: 409 };
    const street = ctx.here.place.kind === "home" ? `area:${ctx.life.areaId}` : placeKey(ctx.here.place);
    const d = realToGame(now);
    const petted = petAnimal(
      state.mood,
      state.moodEvents,
      animal,
      act,
      `${street}:${animal}:${n}`,
      `${d.year}-${d.month}-${d.day}`,
      now,
    );
    if (!petted) return { error: "no_lift", status: 409 };
    return {
      state: { ...state, mood: petted.mood, moodEvents: petted.log },
      result: { animal: { animal, act, delta: petted.delta } },
    };
  });

  change("/family/send", AmountBody, ({ body, state, now, month }) => {
    const { amount } = body as z.infer<typeof AmountBody>;
    if (!(SEND_HOME_AMOUNTS as readonly number[]).includes(amount)) return { error: "bad_amount", status: 409 };
    return {
      state: notify(
        {
          ...state,
          family: { ...state.family, sentHome: state.family.sentHome + amount },
          mood: addMood(state.mood, sendHomeMood(amount), now),
        },
        { month, kind: "family", text: 'Papa: "Iski kya zaroorat thi? …Thank you beta."' },
      ),
      moves: [{ amount: -amount, note: "Sent home to Mummy-Papa" }],
    };
  });

  rishteRoutes(app, change, context, deps);
  flatRoutes(change);
  kitchenRoutes(change);
  cricketRoutes(change);
  rtoRoutes(app, change, deps.now);
  horrorRoutes(change, deps.random);

  return app;
}
