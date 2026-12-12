import { describe, expect, it } from "vitest";
import { weekdayOf } from "../../shared/clock/calendar";
import { BRAND_DEALS, nextStudent, stallItem, TUITION } from "../../shared/economy/hustles";
import { economyHarness } from "./harness.test-util";

/** The first day on or after 2027-02-`from` that falls on `weekday`. */
function dayOn(weekday: number, from = 10): number {
  let d = from;
  while (weekdayOf(2027, 2, d) !== weekday) d++;
  return d;
}

describe("/api/economy tuition", () => {
  it("takes a kid, teaches on a weekday evening at home and gets paid at month end", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(10_000);
    const take = await h.post(cookie, "/hustle/tuition/take");
    expect(take.status).toBe(201);
    const kid = nextStudent("p1", 0);
    expect(take.body.hustles.tuition.students).toEqual([kid]);

    // Morning: no class.
    expect((await h.post(cookie, "/hustle/tuition/teach")).body.error).toBe("not_tuition_time");
    // Four weekday evenings.
    let day = 10;
    for (let i = 0; i < TUITION.expected; i++) {
      day = dayOn(1 + (i % 5), day);
      h.at(2027, 2, day, 18);
      await h.rest();
      const r = await h.post(cookie, "/hustle/tuition/teach");
      expect(r.status).toBe(201);
      expect((await h.post(cookie, "/hustle/tuition/teach")).body.error).toBe("already_taught");
      day++;
    }
    h.at(2027, 3, 2, 10);
    const v = await h.view(cookie);
    expect(v.balance).toBe(10_000 + kid.fee);
    expect((await h.upi(cookie))[0]?.note).toMatch(/^Tuition fee: /);
  });

  it("needs the Player at home and some Energy", async () => {
    const h = economyHarness();
    h.at(2027, 2, dayOn(2), 18);
    const cookie = await h.withLife();
    await h.post(cookie, "/hustle/tuition/take");
    await h.standAt("station:rajiv-chowk");
    expect((await h.post(cookie, "/hustle/tuition/teach")).body.error).toBe("not_at_home");
    await h.standAt("home");
    await h.rest(5);
    expect((await h.post(cookie, "/hustle/tuition/teach")).body.error).toBe("too_tired");
  });

  it("keeps the batch to three kids", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    for (let i = 0; i < TUITION.maxStudents; i++) await h.post(cookie, "/hustle/tuition/take");
    expect((await h.post(cookie, "/hustle/tuition/take")).body.error).toBe("batch_full");
    expect((await h.post(cookie, "/hustle/tuition/drop", { studentId: "kid-0" })).status).toBe(201);
  });
});

describe("/api/economy reels", () => {
  it("shoots at India Gate once a game day, and pays the first brand deal by UPI", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(0);
    expect((await h.post(cookie, "/hustle/reel")).body.error).toBe("no_spot");
    await h.standAt("station:khan-market");
    let r = await h.post(cookie, "/hustle/reel");
    expect(r.status).toBe(201);
    expect(r.body.hustles.reels.followers).toBeGreaterThan(0);
    expect((r.body.reel as { spot: string }).spot).toBe("India Gate");
    expect((await h.post(cookie, "/hustle/reel")).body.error).toBe("already_posted");
    // Post daily until the first deal.
    const first = BRAND_DEALS[0];
    for (let d = 11; d < 40 && r.body.hustles.reels.followers < (first?.followers ?? 0); d++) {
      h.at(2027, 2 + Math.floor((d - 1) / 28), ((d - 1) % 28) + 1, 10);
      await h.standAt(d % 2 ? "hub:connaught-place" : "area:hauz-khas");
      await h.rest();
      r = await h.post(cookie, "/hustle/reel");
      expect(r.status).toBe(201);
    }
    expect(r.body.hustles.reels.deals).toContain(1_000);
    const txns = await h.upi(cookie);
    expect(txns.some((t) => t.note === `Brand deal: ${first?.brand} (Instaglam reel)` && t.amount === first?.pay)).toBe(
      true,
    );
  });
});

describe("/api/economy weekend stall", () => {
  it("buys stock, runs the stall on a Saturday at the bazaar and sells for a profit", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(20_000);
    let r = await h.post(cookie, "/hustle/stall/stock", { itemId: "jhumkas", qty: 40 });
    expect(r.status).toBe(201);
    const cost = 40 * (stallItem("jhumkas")?.cost ?? 0);
    expect(r.body.balance).toBe(20_000 - cost);
    await h.post(cookie, "/hustle/stall/stock", { itemId: "dupattas", qty: 20 });
    await h.standAt("station:dilli-haat-ina");
    h.at(2027, 2, dayOn(3), 12);
    expect((await h.post(cookie, "/hustle/stall/run")).body.error).toBe("market_closed");
    h.at(2027, 2, dayOn(6), 12);
    await h.rest();
    const before = await h.balance();
    r = await h.post(cookie, "/hustle/stall/run");
    expect(r.status).toBe(201);
    const sold = r.body.stall as { revenue: number; fee: number };
    expect(sold.revenue).toBeGreaterThan(sold.fee);
    expect(r.body.balance).toBe(before - sold.fee + sold.revenue);
    expect((await h.upi(cookie))[0]?.note).toMatch(/^Stall sales at Kala Haat/);
    expect((await h.post(cookie, "/hustle/stall/run")).body.error).toBe("already_sold");
  });

  it("refuses unknown stock and too much of it", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(1_00_000);
    expect((await h.post(cookie, "/hustle/stall/stock", { itemId: "nope", qty: 1 })).status).toBe(404);
    for (let i = 0; i < 2; i++) await h.post(cookie, "/hustle/stall/stock", { itemId: "kites", qty: 100 });
    expect((await h.post(cookie, "/hustle/stall/stock", { itemId: "kites", qty: 1 })).body.error).toBe(
      "too_much_stock",
    );
  });
});
