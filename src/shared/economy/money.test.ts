import { describe, expect, it } from "vitest";
import {
  addEmi,
  availableLimit,
  CARD_INTEREST_MONTHLY,
  canSpend,
  cardLimit,
  EMI_PROCESSING_FEE,
  emiMonthly,
  LATE_FEE,
  newCard,
  pay,
  payableNow,
  spend,
  statement,
} from "./credit-card";
import { type Fd, fdBreakValue, fdMaturityMonth, fdMaturityValue, fdValueAt, navOf, sipBuy, sipValue } from "./invest";

describe("fixed deposits", () => {
  const fd: Fd = { id: "fd1", principal: 100_000, rate: 6.25, term: 12, startMonth: "2027-02" };

  it("compound quarterly to maturity", () => {
    expect(fdMaturityMonth(fd)).toBe("2028-02");
    expect(fdMaturityValue(fd)).toBe(Math.round(100_000 * (1 + 0.0625 / 4) ** 4));
    expect(fdValueAt(fd, "2027-02")).toBe(100_000);
    expect(fdValueAt(fd, "2030-01")).toBe(fdMaturityValue(fd));
  });

  it("breaking early pays a point less", () => {
    expect(fdBreakValue(fd, "2027-08")).toBeLessThan(fdValueAt(fd, "2027-08"));
    expect(fdBreakValue(fd, "2027-08")).toBeGreaterThan(100_000);
  });
});

describe("SIP", () => {
  it("NAV is deterministic and starts at 100", () => {
    expect(navOf("2027-01")).toBe(100);
    expect(navOf("2028-06")).toBe(navOf("2028-06"));
  });

  it("grows about 12% a year over the long run, with bad months", () => {
    const tenYears = navOf("2037-01");
    expect(tenYears).toBeGreaterThan(180);
    expect(tenYears).toBeLessThan(600);
    let down = 0;
    for (let y = 2027; y < 2032; y++)
      for (let m = 1; m <= 12; m++) {
        const key = `${y}-${String(m).padStart(2, "0")}`;
        const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
        if (navOf(next) < navOf(key)) down++;
      }
    expect(down).toBeGreaterThan(5);
  });

  it("buys units at the month's NAV", () => {
    let sip = { monthly: 5_000, units: 0, invested: 0, active: true };
    sip = sipBuy(sip, "2027-01");
    expect(sip.units).toBe(50);
    sip = sipBuy(sip, "2027-02");
    expect(sip.invested).toBe(10_000);
    expect(sipValue(sip, "2027-02")).toBe(Math.round(sip.units * navOf("2027-02")));
  });
});

describe("credit card", () => {
  it("limit is 1.5 months of CTC, at least 20k", () => {
    expect(cardLimit(600_000)).toBe(75_000);
    expect(cardLimit(100_000)).toBe(20_000);
  });

  it("paying in full costs nothing extra", () => {
    let card = spend(newCard(600_000), 10_000);
    const s = statement(card);
    expect(s.total).toBe(10_000);
    expect(s.minDue).toBe(500);
    card = pay(s.card, 10_000);
    const next = statement(card);
    expect(next.interest).toBe(0);
    expect(next.lateFee).toBe(0);
    expect(next.total).toBe(0);
  });

  it("paying only the minimum attracts 3.75% a month", () => {
    const s = statement(spend(newCard(600_000), 10_000));
    const next = statement(pay(s.card, s.minDue));
    expect(next.interest).toBe(Math.round((10_000 - 500) * CARD_INTEREST_MONTHLY));
    expect(next.lateFee).toBe(0);
  });

  it("missing the minimum adds a late fee", () => {
    const s = statement(spend(newCard(600_000), 10_000));
    expect(statement(s.card).lateFee).toBe(LATE_FEE);
  });

  it("EMIs bill monthly until done and hold the limit", () => {
    let card = addEmi(newCard(600_000), { id: "e1", label: "Phone", price: 24_000, months: 6 });
    const monthly = emiMonthly(24_000, 6);
    expect(monthly).toBeGreaterThan(4_000);
    expect(availableLimit(card)).toBeLessThan(75_000 - 24_000);
    const first = statement(card);
    expect(first.total).toBe(monthly + EMI_PROCESSING_FEE);
    card = first.card;
    for (let i = 0; i < 6; i++) card = statement(pay(card, payableNow(card))).card;
    expect(card.emis).toEqual([]);
    expect(canSpend(card, 75_000)).toBe(true);
  });

  it("overpaying carries over as credit", () => {
    const s = statement(spend(newCard(600_000), 1_000));
    const next = statement(spend(pay(s.card, 3_000), 500));
    expect(next.total).toBe(0);
    expect(next.card.paid).toBe(1_500);
  });
});
