import { describe, expect, it } from "vitest";
import { gameToReal } from "../clock";
import {
  drinkingWaterCost,
  electricityBill,
  isWaterShort,
  monthBills,
  monthlyUnits,
  tankerCost,
  WATER_SHORT_MONTHS,
} from "./bills";
import { CUT_CHANCE, cutsOn, inverterCharge, isPowerCut, powerAt } from "./power";

describe("electricity", () => {
  it("Delhi: up to 200 units is free", () => {
    const bill = electricityBill("delhi", 180);
    expect(bill.gross).toBe(540);
    expect(bill.net).toBe(0);
    expect(bill.freeScheme).toBe(true);
  });

  it("Delhi: 201-400 units get half off, capped at ₹800", () => {
    const bill = electricityBill("delhi", 300);
    expect(bill.gross).toBe(200 * 3 + 100 * 4.5);
    expect(bill.subsidy).toBe(525);
    expect(bill.net).toBe(525);
    expect(bill.freeScheme).toBe(false);
  });

  it("Delhi: above 400 units, no subsidy", () => {
    expect(electricityBill("delhi", 500).subsidy).toBe(0);
  });

  it("UP slabs plus a fixed charge, no free scheme", () => {
    const bill = electricityBill("noida", 200);
    expect(bill.gross).toBe(100 * 5.5 + 50 * 6 + 50 * 6.5 + 150);
    expect(bill.net).toBe(bill.gross);
  });

  it("a shared flat splits the bill", () => {
    const bill = electricityBill("gurugram", 560, 2);
    expect(bill.share).toBe(Math.round(bill.net / 2));
  });

  it("summer coolers raise the units; PGs use none of their own", () => {
    expect(monthlyUnits("1rk", "2027-06", { inverter: false })).toBeGreaterThan(
      monthlyUnits("1rk", "2027-01", { inverter: false }),
    );
    expect(monthlyUnits("pg", "2027-06", { inverter: true })).toBe(0);
    expect(monthBills({ kind: "pg", cityId: "delhi" }, "2027-06", { inverter: false, ro: false })).toEqual({
      electricity: null,
      water: 0,
    });
  });

  it("a Delhi 1RK in winter pays no bijli at all", () => {
    const bills = monthBills({ kind: "1rk", cityId: "delhi" }, "2027-01", { inverter: false, ro: false });
    expect(bills.electricity?.share).toBe(0);
  });
});

describe("water", () => {
  it("cans unless there is an RO", () => {
    expect(drinkingWaterCost("1rk", false)).toBe(600);
    expect(drinkingWaterCost("1rk", true)).toBe(0);
    expect(drinkingWaterCost("pg", false)).toBe(0);
    expect(tankerCost("2bhk-share")).toBeLessThan(tankerCost("1rk"));
  });
});

describe("water shortage", () => {
  it("runs April to July, by month number or month key", () => {
    expect(WATER_SHORT_MONTHS).toEqual([4, 5, 6, 7]);
    expect([3, 4, 5, 6, 7, 8].map((m) => isWaterShort(m))).toEqual([false, true, true, true, true, false]);
    expect(isWaterShort("2027-07")).toBe(true);
    expect(isWaterShort("2027-12")).toBe(false);
  });
});

describe("power cuts", () => {
  it("are the same for everyone at the same time", () => {
    const d = { year: 2027, month: 6, day: 10 };
    expect(cutsOn("ghaziabad", d)).toEqual(cutsOn("ghaziabad", d));
  });

  it("are rarer in Delhi than in Ghaziabad and Greater Noida", () => {
    const days = (city: string) => {
      let n = 0;
      for (let m = 1; m <= 12; m++)
        for (let d = 1; d <= 28; d++) if (cutsOn(city, { year: 2027, month: m, day: d }).length) n++;
      return n;
    };
    expect(days("delhi")).toBeLessThan(days("ghaziabad") / 3);
    expect(days("delhi")).toBeLessThan(days("greater-noida") / 3);
    expect(CUT_CHANCE.delhi?.[1]).toBeLessThan(CUT_CHANCE["greater-noida"]?.[1] ?? 0);
  });

  it("isPowerCut follows the day's windows", () => {
    let found = false;
    for (let day = 1; day <= 28 && !found; day++) {
      const [w] = cutsOn("greater-noida", { year: 2027, month: 6, day });
      if (!w) continue;
      found = true;
      expect(isPowerCut("greater-noida", gameToReal({ year: 2027, month: 6, day, hour: w.start, minute: 10 }))).toBe(
        true,
      );
    }
    expect(found).toBe(true);
  });

  it("the inverter starts full, drains in cuts and keeps the lights on", () => {
    const bought = gameToReal({ year: 2027, month: 6, day: 1, hour: 0, minute: 0 });
    expect(inverterCharge("greater-noida", bought, bought)).toBe(100);
    for (let day = 2; day <= 28; day++) {
      const [w] = cutsOn("greater-noida", { year: 2027, month: 6, day });
      if (!w) continue;
      const inCut = gameToReal({ year: 2027, month: 6, day, hour: w.start, minute: 30 });
      const p = powerAt("greater-noida", bought, inCut);
      expect(p.cut).toBe(true);
      expect(p.lightsOn).toBe(true);
      expect(powerAt("greater-noida", null, inCut).lightsOn).toBe(false);
      return;
    }
  });
});
