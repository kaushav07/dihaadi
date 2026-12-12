import { describe, expect, it } from "vitest";
import {
  buybackValue,
  COIN_GRAMS,
  coinPrice,
  digitalGrams,
  GOLD_START,
  goldDayOn,
  goldDays,
  goldPrice,
  goldValue,
  nextGoldDay,
} from "./gold";
import { addMonths } from "./months";

describe("gold price", () => {
  it("starts near late-2025 prices and grows about 10% a year", () => {
    expect(goldPrice("2027-01")).toBe(GOLD_START);
    const cagr = (goldPrice("2047-01") / GOLD_START) ** (1 / 20) - 1;
    expect(cagr).toBeGreaterThan(0.07);
    expect(cagr).toBeLessThan(0.13);
  });

  it("is the same for everyone", () => {
    expect(goldPrice("2030-10")).toBe(goldPrice("2030-10"));
  });
});

describe("buying and selling gold", () => {
  it("never sells back for more than it cost, the same month", () => {
    for (let i = 0; i < 60; i++) {
      const month = addMonths("2027-01", i);
      for (const amount of [100, 999, 5_000, 51_000]) {
        expect(buybackValue(digitalGrams(amount, month), month)).toBeLessThan(amount);
      }
      for (const g of COIN_GRAMS) {
        expect(buybackValue(g, month)).toBeLessThan(coinPrice(g, month, true));
      }
    }
  });

  it("takes GST out before the grams", () => {
    const grams = digitalGrams(10_300, "2027-01");
    expect(grams).toBeCloseTo(10_000 / GOLD_START, 4);
    expect(grams).toBeLessThanOrEqual(10_000 / GOLD_START);
  });

  it("waives the making charge on coins on a festival", () => {
    expect(coinPrice(10, "2027-01", true)).toBe(Math.ceil(10 * GOLD_START * 1.03));
    expect(coinPrice(10, "2027-01", false)).toBeGreaterThan(coinPrice(10, "2027-01", true));
  });

  it("values digital gold and coins together", () => {
    const v = goldValue({ digital: 1, coins: 2, invested: 0 }, "2027-01");
    expect(v).toBe(buybackValue(1, "2027-01") + buybackValue(2, "2027-01"));
    expect(goldValue(null, "2027-01")).toBe(0);
  });
});

describe("gold days", () => {
  it("puts Dhanteras two days before Diwali and Akshaya Tritiya in spring", () => {
    // 2026: Diwali on 8 November, Dhanteras on the 6th; Holi on 4 March, Akshaya Tritiya on 19 April.
    const d = goldDays(2026);
    expect(d["akshaya-tritiya"]).toEqual({ year: 2026, month: 4, day: 19 });
    expect(d.dhanteras.month).toBeGreaterThanOrEqual(10);
    for (let y = 2027; y <= 2045; y++) {
      const g = goldDays(y);
      expect([4, 5]).toContain(g["akshaya-tritiya"].month);
      expect([10, 11]).toContain(g.dhanteras.month);
    }
  });

  it("finds the gold day on a date and the next one", () => {
    const at = goldDays(2028)["akshaya-tritiya"];
    expect(goldDayOn(at)).toBe("akshaya-tritiya");
    expect(goldDayOn({ year: 2028, month: 1, day: 2 })).toBeNull();
    const next = nextGoldDay({ year: 2028, month: 1, day: 2 });
    expect(next.id).toBe("akshaya-tritiya");
    expect(next.inDays).toBeGreaterThan(0);
    expect(nextGoldDay(at).inDays).toBe(0);
  });
});
