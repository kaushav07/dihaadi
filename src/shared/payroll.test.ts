import { describe, expect, it } from "vitest";
import { incomeTax, monthlyPayslip, roomRent, salaryStructure, slabTax } from "./payroll";

describe("incomeTax (new regime, FY 2025-26)", () => {
  it("charges slabs at their boundaries", () => {
    expect(slabTax(400_000)).toBe(0);
    expect(slabTax(800_000)).toBe(20_000);
    expect(slabTax(1_200_000)).toBe(60_000);
    expect(slabTax(1_600_000)).toBe(120_000);
    expect(slabTax(2_000_000)).toBe(200_000);
    expect(slabTax(2_400_000)).toBe(300_000);
    expect(slabTax(3_000_000)).toBe(480_000);
  });

  it("charges nothing up to ₹12 lakh thanks to the 87A rebate", () => {
    expect(incomeTax(0)).toBe(0);
    expect(incomeTax(-5)).toBe(0);
    expect(incomeTax(800_000)).toBe(0);
    expect(incomeTax(1_200_000)).toBe(0);
  });

  it("gives marginal relief just above ₹12 lakh", () => {
    // Slab tax 61,500, but no more than the 10,000 above the limit; plus 4% cess.
    expect(incomeTax(1_210_000)).toBe(10_400);
    // Relief ends where slab tax falls below the excess.
    expect(incomeTax(1_300_000)).toBe(Math.round(75_000 * 1.04));
  });

  it("adds 4% cess above the rebate", () => {
    expect(incomeTax(1_600_000)).toBe(124_800);
    expect(incomeTax(2_400_000)).toBe(312_000);
  });

  it("adds surcharge above ₹50 lakh with marginal relief", () => {
    const at50 = slabTax(5_000_000);
    expect(incomeTax(5_000_000)).toBe(Math.round(at50 * 1.04));
    // ₹1,000 over the threshold costs at most ₹1,000 more before cess.
    expect(incomeTax(5_001_000)).toBe(Math.round((at50 + 1_000) * 1.04));
    expect(incomeTax(8_000_000)).toBe(Math.round(slabTax(8_000_000) * 1.1 * 1.04));
  });
});

describe("salaryStructure", () => {
  it("splits CTC into variable, basic, HRA, special and PF", () => {
    const s = salaryStructure(1_000_000, 10);
    expect(s.variable).toBe(100_000);
    expect(s.basic).toBe(360_000);
    expect(s.hra).toBe(180_000);
    expect(s.employerPf).toBe(43_200);
    expect(s.employeePf).toBe(43_200);
    expect(s.gross).toBe(856_800);
    expect(s.basic + s.hra + s.special).toBe(s.gross);
    expect(s.gross + s.employerPf + s.variable).toBe(s.ctc);
    expect(s.tax).toBe(0);
  });

  it("gives interns no variable pay and no PF", () => {
    const s = salaryStructure(180_000, 25, true);
    expect(s).toMatchObject({ variable: 0, employerPf: 0, employeePf: 0, gross: 180_000, tax: 0 });
  });
});

describe("monthlyPayslip", () => {
  const s = salaryStructure(2_400_000, 20);

  it("pays a whole month", () => {
    const p = monthlyPayslip(s, { daysInMonth: 30, employedDays: 30, unpaidDays: 0 });
    expect(p.gross).toBe(Math.round(s.gross / 12));
    expect(p.earned).toBe(p.gross);
    expect(p.pf).toBe(Math.round(s.employeePf / 12));
    expect(p.tax).toBe(Math.round(s.tax / 12));
    expect(p.variableWithheld).toBe(40_000);
    expect(p.inHand).toBe(p.gross - p.pf - p.tax);
  });

  it("deducts gross / days-in-month for each unpaid day", () => {
    const p = monthlyPayslip(s, { daysInMonth: 31, employedDays: 31, unpaidDays: 3 });
    expect(p.unpaidDeduction).toBe(Math.round((p.gross / 31) * 3));
    expect(p.pf).toBe(Math.round((s.employeePf / 12) * (28 / 31)));
  });

  it("pro-rates the joining month and never goes below zero", () => {
    const p = monthlyPayslip(s, { daysInMonth: 28, employedDays: 14, unpaidDays: 0 });
    expect(p.earned).toBe(Math.round(p.gross / 2));
    const broke = monthlyPayslip(s, { daysInMonth: 28, employedDays: 14, unpaidDays: 20 });
    expect(broke.unpaidDays).toBe(14);
    expect(broke.inHand).toBe(0);
  });
});

describe("roomRent", () => {
  it("charges by city", () => {
    expect(roomRent("gurugram")).toBe(12_000);
    expect(roomRent("nowhere")).toBe(9_000);
  });
});
