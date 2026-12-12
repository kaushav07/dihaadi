import { describe, expect, it } from "vitest";
import { fundNav, unitsFor, worth } from "../../shared/economy/funds";
import { buybackValue, coinPrice, digitalGrams, goldDays } from "../../shared/economy/gold";
import { economyHarness } from "./harness.test-util";

describe("/api/economy funds and gold (Ugao)", () => {
  it("puts a lump sum into a fund and redeems it without making money from rounding", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(50_000);
    const r = await h.post(cookie, "/funds/lump", { fundId: "flexi-cap", amount: 12_345 });
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(50_000 - 12_345);
    const held = r.body.invest.funds.find((f) => f.id === "flexi-cap")?.holding;
    expect(held?.units).toBe(unitsFor(12_345, fundNav("flexi-cap", "2027-02")));
    expect(held?.value).toBeLessThanOrEqual(12_345);
    const out = await h.post(cookie, "/funds/redeem", { fundId: "flexi-cap" });
    expect(out.status).toBe(201);
    expect(out.body.balance).toBe(50_000 - 12_345 + worth(held?.units ?? 0, fundNav("flexi-cap", "2027-02")));
    expect(out.body.balance).toBeLessThanOrEqual(50_000);
    expect((await h.upi(cookie)).slice(0, 2).map((t) => t.note)).toEqual([
      "Redeemed: Jugaadu Flexi Cap Fund",
      "Lump sum: Jugaadu Flexi Cap Fund",
    ]);
  });

  it("adds a lump sum to the index fund's SIP holding", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(50_000);
    await h.post(cookie, "/sip", { monthly: 1_000 });
    const r = await h.post(cookie, "/funds/lump", { fundId: "index", amount: 5_000 });
    expect(r.body.savings.sip).toMatchObject({ monthly: 1_000, active: true, invested: 5_000 });
  });

  it("runs a debt fund SIP in the monthly sync", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(50_000);
    expect((await h.post(cookie, "/funds/sip", { fundId: "debt", monthly: 3_000 })).status).toBe(201);
    h.months(1);
    const v = await h.view(cookie);
    const debt = v.invest.funds.find((f) => f.id === "debt")?.holding;
    expect(debt).toMatchObject({ monthly: 3_000, invested: 3_000, active: true });
    expect(v.balance).toBe(47_000);
    expect(v.netWorth.funds).toBe(debt?.value);
    expect(v.inbox.some((n) => n.kind === "invest")).toBe(true);
    expect((await h.post(cookie, "/funds/sip", { fundId: "debt", monthly: 0 })).status).toBe(201);
  });

  it("refuses a too-small lump sum or SIP and a redeem of nothing", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(50_000);
    expect((await h.post(cookie, "/funds/lump", { fundId: "debt", amount: 500 })).status).toBe(400);
    expect((await h.post(cookie, "/funds/sip", { fundId: "debt", monthly: 100 })).status).toBe(409);
    expect((await h.post(cookie, "/funds/redeem", { fundId: "large-cap" })).status).toBe(409);
    expect((await h.post(cookie, "/funds/lump", { fundId: "debt", amount: 60_000 })).status).toBe(402);
  });

  it("buys digital gold and a coin, and sells them back for less", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(100_000);
    let r = await h.post(cookie, "/gold/digital", { amount: 5_000 });
    expect(r.status).toBe(201);
    expect(r.body.invest.gold.holding?.digital).toBe(digitalGrams(5_000, "2027-02"));
    r = await h.post(cookie, "/gold/coin", { grams: 2 });
    const coin = coinPrice(2, "2027-02", false);
    expect(r.body.balance).toBe(100_000 - 5_000 - coin);
    expect(r.body.netWorth.gold).toBe(r.body.invest.gold.holding?.value);
    r = await h.post(cookie, "/gold/sell", { kind: "coins" });
    expect(r.body.balance).toBe(100_000 - 5_000 - coin + buybackValue(2, "2027-02"));
    expect(r.body.invest.gold.holding?.coins).toBe(0);
    r = await h.post(cookie, "/gold/sell", { kind: "digital" });
    expect(r.body.invest.gold.holding).toBeNull();
    expect(r.body.balance).toBeLessThan(100_000);
    expect((await h.post(cookie, "/gold/sell", { kind: "digital" })).status).toBe(409);
  });

  it("waives the making charge on Dhanteras and lifts the mood", async () => {
    const d = goldDays(2027).dhanteras;
    const h = economyHarness();
    h.at(d.year, d.month, d.day, 11);
    const cookie = await h.withLife(100_000);
    const before = (await h.view(cookie)).mood.value;
    expect((await h.view(cookie)).invest.gold.today).toBe("Dhanteras");
    const r = await h.post(cookie, "/gold/coin", { grams: 1 });
    const month = `${d.year}-${String(d.month).padStart(2, "0")}`;
    expect(r.body.balance).toBe(100_000 - coinPrice(1, month, true));
    expect(r.body.mood.value).toBeGreaterThan(before);
  });

  it("shows the tax note and the next gold day", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    const v = await h.view(cookie);
    expect(v.invest.taxNote).toContain("LTCG");
    expect(v.invest.gold.next.inDays).toBeGreaterThan(0);
    expect(v.invest.funds).toHaveLength(4);
    expect(v.savings.rates[36]).toBe(7.25);
  });
});
