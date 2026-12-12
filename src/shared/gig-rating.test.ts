import { describe, expect, it } from "vitest";
import {
  countOrder,
  DAILY_TARGET,
  nextStars,
  noOrderChance,
  ordersToday,
  STARS_START,
  starsLabel,
  starvedOfOrders,
} from "./gig-rating";

describe("gig rating", () => {
  it("falls with late deliveries and rises with good ones", () => {
    const late = nextStars(STARS_START, 2);
    expect(late).toBeLessThan(STARS_START);
    expect(nextStars(late, 5)).toBeGreaterThan(late);
    expect(starsLabel(480)).toBe("4.80");
  });

  it("a low rating means fewer orders", () => {
    expect(noOrderChance(470)).toBe(0);
    expect(noOrderChance(400)).toBeGreaterThan(noOrderChance(430));
    let starved = 0;
    for (let i = 0; i < 200; i++) if (starvedOfOrders(350, `s${i}`)) starved++;
    expect(starved).toBeGreaterThan(100);
    expect(starvedOfOrders(490, "x")).toBe(false);
  });

  it("pays the daily incentive once, on the 20th order", () => {
    let count = null;
    let bonus = 0;
    for (let i = 0; i < 25; i++) {
      const r = countOrder("zwiggy-partner", count, "2027-03-05");
      count = r.count;
      bonus += r.bonus;
    }
    expect(bonus).toBe(DAILY_TARGET["zwiggy-partner"].bonus);
    expect(countOrder("zwiggy-partner", count, "2027-03-06").count.orders).toBe(1);
  });
});
