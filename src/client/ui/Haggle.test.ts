import { describe, expect, it } from "vitest";
import { haggleDay, offerRange, replayHaggle } from "../../shared/haggle";
import { shopItem } from "../../shared/shop";
import { beginHaggle, haggleBuy, moveHaggle, patienceCups, sliderStart } from "./Haggle";
import { bargainText } from "./ShopCounter";

const tee = shopItem("export-tee");
if (!tee) throw new Error("export-tee missing from the catalog");
const SHOP = "vendor:Export Surplus Wala";
const NOW = Date.UTC(2027, 2, 4, 12);

describe("haggling at the counter", () => {
  it("starts today's haggle with his quote and no moves", () => {
    const h = beginHaggle(SHOP, tee, NOW);
    expect(h.day).toBe(haggleDay(NOW));
    expect(h.moves).toEqual([]);
    expect(h.state.ask).toBe(h.state.setup.quote);
  });

  it("keeps the moves the server will replay, and only moves that counted", () => {
    let h = beginHaggle(SHOP, tee, NOW);
    h = moveHaggle(h, { kind: "offer", amount: 100 });
    h = moveHaggle(h, { kind: "offer", amount: 0 });
    expect(h.moves).toEqual([{ kind: "offer", amount: 100 }]);
    h = moveHaggle(h, { kind: "accept" });
    expect(h.state.status).toBe("deal");
    const buy = haggleBuy(h);
    const seed = `${SHOP}|export-tee|${buy.day}`;
    expect(replayHaggle(tee.price, seed, buy.moves)).toEqual(h.state);
  });

  it("shows his patience as chai cups and starts the slider in range", () => {
    const h = beginHaggle(SHOP, tee, NOW);
    expect(patienceCups(h.state)).toBe("☕".repeat(h.state.patience));
    const after = moveHaggle(h, { kind: "offer", amount: 20 });
    expect(patienceCups(after.state)).toContain("·");
    const { min, max } = offerRange(h.state);
    const start = sliderStart(h.state);
    expect(start).toBeGreaterThanOrEqual(min);
    expect(start).toBeLessThanOrEqual(max);
  });

  it("toasts the bachat", () => {
    expect(bargainText({ saved: 130, bachat: 450, mood: 2 })).toBe("Bachat: ₹130! Total bazaar bachat ₹450. Mood +2.");
    expect(bargainText({ saved: 30, bachat: 30, mood: 0 })).not.toContain("Mood");
  });
});
