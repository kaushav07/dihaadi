import { describe, expect, it } from "vitest";
import { MAX_MONTHS_PER_CHECK_IN, monthsBetween, nextMonth, settleMonths } from "./pay-day";
import { monthlyPayslip, salaryStructure } from "./payroll";

const job = {
  companyId: "infosus",
  title: "Systems Engineer",
  ctc: 600_000,
  level: "junior",
  variablePayPercent: 8,
  startedGameDate: "2027-04-16",
};

describe("months", () => {
  it("steps across years and stops before the current month", () => {
    expect(nextMonth("2027-12")).toBe("2028-01");
    expect(monthsBetween("2027-11", "2028-02")).toEqual(["2027-11", "2027-12", "2028-01"]);
    expect(monthsBetween("2027-11", "2027-11")).toEqual([]);
    expect(monthsBetween("2027-01", "2099-01")).toHaveLength(MAX_MONTHS_PER_CHECK_IN);
  });
});

describe("settleMonths", () => {
  it("settles several months in order, pro-rating the joining month and deducting unpaid days", () => {
    const rows = settleMonths({
      months: ["2027-03", "2027-04", "2027-05"],
      balance: 12_000,
      cityId: "delhi",
      lifeStartedGameDate: "2027-03-01",
      job,
      unpaidDays: new Map([["2027-05", 2]]),
    });
    const s = salaryStructure(600_000, 8);
    // March: no Job yet, rent only.
    expect(rows[0]).toMatchObject({ month: "2027-03", payslip: null, inHand: 0, rent: 9_000, balanceAfter: 3_000 });
    // April: joined on the 16th, so 15 of 30 days.
    const april = monthlyPayslip(s, { daysInMonth: 30, employedDays: 15, unpaidDays: 0 });
    expect(rows[1]).toMatchObject({ companyId: "infosus", payslip: april, inHand: april.inHand });
    const may = monthlyPayslip(s, { daysInMonth: 31, employedDays: 31, unpaidDays: 2 });
    expect(rows[2]?.payslip).toEqual(may);
    expect(rows[2]?.balanceAfter).toBe(12_000 - 27_000 + april.inHand + may.inHand);
  });

  it("pro-rates the first rent and lets the balance go negative", () => {
    const rows = settleMonths({
      months: ["2027-04", "2027-05"],
      balance: 1_000,
      cityId: "gurugram",
      lifeStartedGameDate: "2027-04-21",
      job: null,
      unpaidDays: new Map(),
    });
    expect(rows.map((r) => r.rent)).toEqual([4_000, 12_000]);
    expect(rows[1]?.balanceAfter).toBe(-15_000);
  });
});

describe("settleMonths under a lease", () => {
  it("charges no single-room rent from the month the lease started", () => {
    const out = settleMonths({
      months: ["2027-02", "2027-03"],
      balance: 0,
      cityId: "delhi",
      lifeStartedGameDate: "2027-01-01",
      job: null,
      unpaidDays: new Map(),
      leaseFrom: "2027-03",
    });
    expect(out.map((m) => m.rent)).toEqual([9_000, 0]);
  });
});
