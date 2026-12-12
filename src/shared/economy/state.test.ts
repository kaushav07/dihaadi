import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { newCard, spend } from "./credit-card";
import { LIBRARY, NEW_EXAMS } from "./exams";
import { fundNav, holdingValue } from "./funds";
import { goldValue } from "./gold";
import { housingOption, newLease } from "./housing";
import { NEW_HUSTLES, nextStudent, TUITION } from "./hustles";
import { fdMaturityValue, navOf } from "./invest";
import {
  countMilestone,
  type EconomyState,
  holdingOf,
  isStepUp,
  milestonesOf,
  netWorth,
  newEconomy,
  normalizeEconomy,
  notify,
  portfolioValue,
  settleMonth,
  withHolding,
} from "./state";

const flat = housingOption("1rk-noida-15");
const delhiFlat = housingOption("1rk-munirka");
if (!flat || !delhiFlat) throw new Error("missing");
const infosus = companies.find((c) => c.id === "infosus") ?? null;

const ctx = { playerId: "p1", job: null, company: null, review: null };

describe("settling a month", () => {
  it("charges bills and next month's rent", () => {
    const state = { ...newEconomy(), lease: newLease(flat, "2027-01") };
    const r = settleMonth(state, { ...ctx, month: "2027-01", balance: 50_000 });
    expect(r.moves.map((m) => m.note)).toEqual([
      "Bijli bill (90 units)",
      "Paani ke can (20 L x 15)",
      "Rent to landlord (2/2027)",
    ]);
    expect(r.moves.at(-1)?.amount).toBe(-11_000);
    expect(r.state.settledThrough).toBe("2027-01");
  });

  it("a Delhi winter bill is zero and says thanks to the scheme", () => {
    const state = { ...newEconomy(), lease: newLease(delhiFlat, "2027-01"), ro: true };
    const r = settleMonth(state, { ...ctx, month: "2027-01", balance: 50_000 });
    expect(r.moves.map((m) => m.note)).toEqual(["Rent to landlord (2/2027)"]);
    expect(r.state.inbox.some((n) => n.text.includes("200 free units"))).toBe(true);
  });

  it("three missed rents evict, and the deposit covers the dues", () => {
    let state: EconomyState = { ...newEconomy(), lease: newLease(flat, "2027-01") };
    let evicted = false;
    for (const month of ["2027-01", "2027-02", "2027-03"]) {
      const r = settleMonth(state, { ...ctx, month, balance: 0 });
      state = r.state;
      evicted = r.evicted;
    }
    expect(evicted).toBe(true);
    expect(state.lease).toBeNull();
    expect(state.inbox.map((n) => n.kind)).toContain("home");
  });

  it("matures FDs and runs the SIP", () => {
    const state = {
      ...newEconomy(),
      fds: [{ id: "f", principal: 10_000, rate: 5.75, term: 6 as const, startMonth: "2027-01" }],
      sip: { monthly: 1_000, units: 0, invested: 0, active: true },
    };
    const r = settleMonth(state, { ...ctx, month: "2027-06", balance: 5_000 });
    expect(r.moves[0]?.amount).toBe(fdMaturityValue(state.fds[0] as never));
    expect(r.state.fds).toEqual([]);
    expect(r.state.sip?.units).toBeCloseTo(1_000 / navOf("2027-06"), 3);
  });

  it("runs SIPs in the other funds too, with their own UPI lines", () => {
    const state = {
      ...newEconomy(),
      funds: { debt: { monthly: 2_000, units: 0, invested: 0, active: true } },
    };
    const r = settleMonth(state, { ...ctx, month: "2027-06", balance: 5_000 });
    expect(r.moves).toEqual([{ amount: -2_000, note: "SIP: Gullak Short Duration Debt Fund" }]);
    expect(r.state.funds.debt?.invested).toBe(2_000);
    expect(r.state.funds.debt?.units).toBeCloseTo(2_000 / fundNav("debt", "2027-06"), 3);
  });

  it("settles the month's returns into a portfolio notice", () => {
    const state = {
      ...newEconomy(),
      funds: { "flexi-cap": { monthly: 0, units: 100, invested: 10_000, active: false } },
      gold: { digital: 1, coins: 0, invested: 12_360 },
    };
    const r = settleMonth(state, { ...ctx, month: "2027-06", balance: 0 });
    const note = r.state.inbox.find((n) => n.kind === "invest");
    expect(note?.text).toContain(`₹${portfolioValue(state, "2027-07").toLocaleString("en-IN")}`);
    expect(r.moves).toEqual([]);
  });

  it("bounces the SIP when broke", () => {
    const state = { ...newEconomy(), sip: { monthly: 1_000, units: 0, invested: 0, active: true } };
    const r = settleMonth(state, { ...ctx, month: "2027-06", balance: 100 });
    expect(r.moves).toEqual([]);
    expect(r.state.inbox[0]?.kind).toBe("sip");
  });

  it("issues the card statement", () => {
    const state = { ...newEconomy(), card: spend(newCard(600_000), 2_000) };
    const r = settleMonth(state, { ...ctx, month: "2027-06", balance: 100 });
    expect(r.state.card?.billed).toBe(2_000);
    expect(r.state.inbox[0]?.kind).toBe("card");
  });

  it("March ends with the appraisal", () => {
    const r = settleMonth(newEconomy(), {
      ...ctx,
      month: "2028-03",
      balance: 0,
      job: { companyId: "infosus", level: "junior", ctc: 400_000, title: "Systems Engineer" },
      company: infosus,
      review: { paidDays: 200, unpaidDays: 5, qualities: [80, 75], goodwill: 0 },
    });
    expect(r.appraisal?.newCtc).toBeGreaterThan(400_000);
    expect(r.state.career.lastAppraisal?.month).toBe("2028-04");
    expect(r.state.milestones.appraisals).toBe(1);
    expect(r.state.milestones.promotions).toBe(r.appraisal?.promotedTo ? 1 : 0);
  });
});

describe("net worth", () => {
  it("adds savings and the deposit, takes away what is owed", () => {
    const state = {
      ...newEconomy(),
      lease: { ...newLease(flat, "2027-01"), arrears: 1_000 },
      card: spend(newCard(600_000), 3_000),
      fds: [{ id: "f", principal: 10_000, rate: 6.25, term: 12 as const, startMonth: "2027-01" }],
    };
    const w = netWorth(state, 5_000, "2027-01");
    expect(w.total).toBe(5_000 + 10_000 + 22_000 - 3_000 - 1_000);
  });
});

describe("state document", () => {
  it("fills missing fields and keeps the inbox short", () => {
    expect(normalizeEconomy({ ro: true }).career.interviewed).toEqual([]);
    let s = newEconomy();
    for (let i = 0; i < 40; i++) s = notify(s, { month: "2027-01", kind: "bills", text: `n${i}` });
    expect(s.inbox).toHaveLength(30);
    expect(s.inbox[0]?.text).toBe("n39");
  });
});

describe("milestones", () => {
  it("start at zero and count up", () => {
    expect(milestonesOf(newEconomy())).toEqual({ appraisals: 0, promotions: 0, moves: 0 });
    expect(milestonesOf(countMilestone(newEconomy(), "moves")).moves).toBe(1);
  });

  it("read older documents' lease and last appraisal as one each", () => {
    const old = normalizeEconomy({ lease: newLease(flat, "2027-01") });
    expect(old.milestones).toEqual({ appraisals: 0, promotions: 0, moves: 0 });
    expect(milestonesOf(old).moves).toBe(1);
  });

  it("call a switch to a higher rung a step up", () => {
    expect(isStepUp("junior", "senior")).toBe(true);
    expect(isStepUp("senior", "senior")).toBe(false);
    expect(isStepUp("lead", "junior")).toBe(false);
    expect(isStepUp(null, "lead")).toBe(false);
  });
});

describe("fund holdings", () => {
  it("keeps the index fund in the old SIP field and the rest by id", () => {
    const h = { monthly: 0, units: 5, invested: 500, active: false };
    let state = withHolding(newEconomy(), "index", h);
    expect(state.sip).toEqual(h);
    state = withHolding(state, "large-cap", h);
    expect(holdingOf(state, "large-cap")).toEqual(h);
    state = withHolding(state, "large-cap", null);
    expect(state.funds).toEqual({});
  });

  it("counts funds and gold in net worth", () => {
    const state = {
      ...newEconomy(),
      funds: { debt: { monthly: 0, units: 100, invested: 1_000, active: false } },
      gold: { digital: 0, coins: 2, invested: 25_000 },
    };
    const w = netWorth(state, 1_000, "2027-03");
    expect(w.funds).toBe(holdingValue(state.funds.debt, "debt", "2027-03"));
    expect(w.gold).toBe(goldValue(state.gold, "2027-03"));
    expect(w.total).toBe(1_000 + w.funds + w.gold);
  });

  it("gives old documents an empty fund list", () => {
    expect(normalizeEconomy({ sip: null } as never).funds).toEqual({});
    expect(normalizeEconomy({ sip: null } as never).gold).toBeNull();
  });
});

describe("hustles and exams in the month's settlement", () => {
  it("pays tuition fees with a line per kid", () => {
    const kid = nextStudent("p1", 0);
    const state: EconomyState = {
      ...newEconomy(),
      hustles: { ...NEW_HUSTLES, tuition: { students: [kid], sessions: TUITION.expected, lastDay: null, taken: 1 } },
    };
    const r = settleMonth(state, { ...ctx, month: "2027-03", balance: 0 });
    expect(r.moves).toEqual([{ amount: kid.fee, note: expect.stringMatching(/^Tuition fee: /) }]);
    expect(r.state.hustles.tuition.sessions).toBe(0);
  });

  it("renews the library seat, or lets it lapse when broke", () => {
    const state: EconomyState = { ...newEconomy(), exams: { ...NEW_EXAMS, library: "2027-03" } };
    const paid = settleMonth(state, { ...ctx, month: "2027-03", balance: 10_000 });
    expect(paid.moves[0]?.amount).toBe(-LIBRARY.monthly);
    expect(paid.state.exams.library).toBe("2027-04");
    const lapsed = settleMonth(state, { ...ctx, month: "2027-03", balance: 100 });
    expect(lapsed.moves).toEqual([]);
    expect(lapsed.state.exams.library).toBeNull();
  });

  it("sits the UPSC prelims at the end of May", () => {
    const state: EconomyState = {
      ...newEconomy(),
      exams: { ...NEW_EXAMS, upsc: { ...NEW_EXAMS.upsc, prep: 5, attempt: { year: 2027, stage: "registered" } } },
    };
    const r = settleMonth(state, { ...ctx, month: "2027-05", balance: 0 });
    expect(r.state.exams.upsc.attempts).toBe(1);
    expect(r.state.inbox.some((n) => n.kind === "exam" && n.text.includes("UPSC 2027"))).toBe(true);
  });

  it("fills hustles and exams into old documents", () => {
    const old = normalizeEconomy({ hustles: { reels: { followers: 50 } } } as never);
    expect(old.hustles.reels.followers).toBe(50);
    expect(old.hustles.tuition.students).toEqual([]);
    expect(old.exams.cat.prep).toBe(0);
  });
});
