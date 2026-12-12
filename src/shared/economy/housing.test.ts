import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { monthBills } from "./bills";
import {
  chargeRent,
  HOUSING_OPTIONS,
  housingOption,
  isSharedFlat,
  moveInCost,
  moveOutRefund,
  newLease,
  renewedRent,
  renewsIn,
  rentStatus,
  sharersOf,
} from "./housing";
import { addMonths, monthsApart } from "./months";

const pg = housingOption("pg-laxmi-nagar");
const flat = housingOption("1rk-noida-15");

describe("housing options", () => {
  it("are in real Areas of their city", () => {
    for (const h of HOUSING_OPTIONS) {
      const area = ncrMap.areas.find((a) => a.id === h.areaId);
      expect(area?.cityId, h.id).toBe(h.cityId);
    }
  });

  it("PGs in Laxmi Nagar and Mukherjee Nagar cost 7-12k with food", () => {
    for (const id of ["pg-laxmi-nagar", "pg-mukherjee-nagar"]) {
      const h = housingOption(id);
      expect(h?.foodIncluded).toBe(true);
      expect(h?.rent).toBeGreaterThanOrEqual(7_000);
      expect(h?.rent).toBeLessThanOrEqual(12_000);
    }
  });
});

describe("moving in", () => {
  it("a flat costs a month's brokerage, two months' deposit and the first rent", () => {
    if (!flat) throw new Error("missing");
    expect(moveInCost(flat)).toEqual({ broker: 11_000, deposit: 22_000, rent: 11_000, total: 44_000 });
  });

  it("a PG has no broker and one month's deposit", () => {
    if (!pg) throw new Error("missing");
    expect(moveInCost(pg).broker).toBe(0);
    expect(moveInCost(pg).deposit).toBe(pg.rent);
  });
});

describe("rent", () => {
  it("renews with a 10% hike every 11 months", () => {
    if (!flat) throw new Error("missing");
    const lease = newLease(flat, "2027-01");
    expect(renewsIn(lease, "2027-01")).toBe(false);
    expect(renewsIn(lease, addMonths("2027-01", 10))).toBe(false);
    expect(renewsIn(lease, addMonths("2027-01", 11))).toBe(true);
    expect(renewsIn(lease, addMonths("2027-01", 22))).toBe(true);
    expect(renewedRent(11_000)).toBe(12_100);
    expect(renewedRent(8_500)).toBe(9_400);
    const r = chargeRent(lease, "2027-12", 100_000);
    expect(r.renewed).toBe(true);
    expect(r.paid).toBe(12_100);
  });

  it("missed rent warns, then final notice, then eviction", () => {
    if (!flat) throw new Error("missing");
    let lease = newLease(flat, "2027-01");
    const statuses = [];
    for (const m of ["2027-02", "2027-03", "2027-04"]) {
      const r = chargeRent(lease, m, 500);
      lease = r.lease;
      statuses.push(r.status);
    }
    expect(statuses).toEqual(["warning", "final-notice", "evicted"]);
    expect(lease.arrears).toBe(33_000);
    expect(rentStatus(0)).toBe("ok");
  });

  it("paying clears the arrears and the warnings", () => {
    if (!flat) throw new Error("missing");
    const missed = chargeRent(newLease(flat, "2027-01"), "2027-02", 0).lease;
    const r = chargeRent(missed, "2027-03", 50_000);
    expect(r.paid).toBe(22_000);
    expect(r.lease).toMatchObject({ arrears: 0, missed: 0 });
  });
});

describe("moving out", () => {
  it("deducts painting after six months, cleaning, and arrears", () => {
    if (!flat) throw new Error("missing");
    const lease = { ...newLease(flat, "2027-01"), arrears: 3_000 };
    expect(moveOutRefund(lease, "2027-03").refund).toBe(22_000 - 1_000 - 3_000);
    expect(moveOutRefund(lease, "2027-08").refund).toBe(22_000 - 2_500 - 1_000 - 3_000);
    expect(monthsApart("2027-01", "2027-08")).toBe(7);
  });

  it("a PG returns the whole deposit", () => {
    if (!pg) throw new Error("missing");
    expect(moveOutRefund(newLease(pg, "2027-01"), "2028-01").refund).toBe(pg.rent);
  });
});

describe("shared 3BHKs", () => {
  it("are on offer, and split the bills three ways", () => {
    const three = HOUSING_OPTIONS.filter((o) => o.kind === "3bhk-share");
    expect(three.length).toBeGreaterThanOrEqual(2);
    expect(isSharedFlat("3bhk-share")).toBe(true);
    expect(isSharedFlat("1rk")).toBe(false);
    expect(sharersOf("3bhk-share")).toBe(3);
    const bill = monthBills({ kind: "3bhk-share", cityId: "noida" }, "2027-06", { inverter: false, ro: false });
    expect(bill.electricity?.share).toBe(Math.round((bill.electricity?.net ?? 0) / 3));
  });
});
