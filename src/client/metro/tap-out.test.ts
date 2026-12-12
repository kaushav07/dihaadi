import { describe, expect, it } from "vitest";
import { tapOutLine } from "./tap-out";

const out = { card: null, inside: null };
const card = (balance: number) => ({ balance, deposit: 50 });

describe("tapOutLine", () => {
  it("takes a token back, and names an excess fare from the bank", () => {
    expect(tapOutLine({ byToken: true, charged: 0, state: out })).toBe("Token jama. Safar poora!");
    expect(tapOutLine({ byToken: true, charged: 10, state: { ...out, card: card(90) } })).toBe(
      "Token jama · excess fare ₹10, bank se",
    );
  });

  it("charges a card and shows what is left once outside", () => {
    expect(tapOutLine({ byToken: false, charged: 30, state: { ...out, card: card(70) } })).toBe(
      "Kiraya ₹30 · card ₹70",
    );
    expect(tapOutLine({ byToken: false, charged: 0, state: { ...out, card: card(70) } })).toBe("Kiraya ₹0 · card ₹70");
  });

  it("says nothing when nothing was paid and there is no card", () => {
    expect(tapOutLine({ byToken: false, charged: 0, state: out })).toBeNull();
    expect(tapOutLine({ byToken: false, charged: 20, state: out })).toBe("Kiraya ₹20");
  });
});
