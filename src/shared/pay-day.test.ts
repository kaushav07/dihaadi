import { describe, expect, it } from "vitest";
import {
  finalSettlement,
  MAX_MONTHS_PER_CHECK_IN,
  monthLabel,
  monthsBetween,
  nextMonth,
  payDayMoves,
  type SettledMonth,
  settleMonths,
} from "./pay-day";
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

describe("pay day in the UPI history", () => {
  const month = (m: Partial<SettledMonth>): SettledMonth => ({
    month: "2027-04",
    companyId: "infosus",
    title: "Systems Engineer",
    payslip: null,
    inHand: 30_000,
    rent: 9_000,
    balanceAfter: 0,
    ...m,
  });

  it("names months", () => {
    expect(monthLabel("2027-04")).toBe("Apr 2027");
    expect(monthLabel("2028-12")).toBe("Dec 2028");
  });

  it("credits salary and debits rent as separate rows, skipping zeros", () => {
    expect(payDayMoves([month({}), month({ month: "2027-05", inHand: 0, title: null })])).toEqual([
      { amount: 30_000, note: "Salary credited: Apr 2027 (Systems Engineer)" },
      { amount: -9_000, note: "Room rent: Apr 2027" },
      { amount: -9_000, note: "Room rent: May 2027" },
    ]);
    expect(payDayMoves([month({ rent: 0 })])).toHaveLength(1);
  });
});

describe("final settlement when the notice ends", () => {
  const job = {
    companyId: "infosus",
    title: "Systems Engineer",
    ctc: 600_000,
    level: "junior",
    variablePayPercent: 10,
    startedGameDate: "2026-06-01",
  };
  const structure = salaryStructure(600_000, 10);

  it("pays the days of the last month worked before the notice ended, pro rata", () => {
    const s = finalSettlement(job, "2027-04-16");
    expect(s?.month).toBe("2027-04");
    expect(s?.days).toBe(15);
    expect(s?.inHand).toBe(monthlyPayslip(structure, { daysInMonth: 30, employedDays: 15, unpaidDays: 0 }).inHand);
    expect(s?.inHand).toBeLessThan(
      monthlyPayslip(structure, { daysInMonth: 30, employedDays: 30, unpaidDays: 0 }).inHand,
    );
  });

  it("pays nothing when the notice ends on the 1st", () => {
    expect(finalSettlement(job, "2027-04-01")).toBeNull();
  });

  it("counts from the joining date when the Job began that same month", () => {
    expect(finalSettlement({ ...job, startedGameDate: "2027-04-10" }, "2027-04-16")?.days).toBe(6);
    expect(finalSettlement({ ...job, startedGameDate: "2027-04-16" }, "2027-04-16")).toBeNull();
  });
});
