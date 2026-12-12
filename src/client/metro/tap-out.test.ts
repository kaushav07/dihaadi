import { describe, expect, it } from "vitest";
import { tapOutLine } from "./tap-out";

const out = { card: null, inside: null };
const card = (balance: number) => ({ balance, deposit: 50 });

describe("tapOutLine", () => {
  it("takes a token back, and names an excess fare from the bank", () => {
    expect(tapOutLine({ media: "token", charged: 0, state: out })).toBe("Token jama. Safar poora!");
    expect(tapOutLine({ media: "token", charged: 10, state: { ...out, card: card(90) } })).toBe(
      "Token jama · excess fare ₹10, bank se",
    );
  });

  it("charges a card and shows what is left once outside", () => {
    expect(tapOutLine({ media: "card", charged: 30, state: { ...out, card: card(70) } })).toBe("Kiraya ₹30 · card ₹70");
    expect(tapOutLine({ media: "card", charged: 0, state: { ...out, card: card(70) } })).toBe("Kiraya ₹0 · card ₹70");
  });

  it("scans a Namo Bharat QR out without naming the card it never touched", () => {
    expect(tapOutLine({ media: "qr", charged: 0, state: { ...out, card: card(70) } })).toBe(
      "QR scan hua. Safar poora!",
    );
    expect(tapOutLine({ media: "qr", charged: 15, state: out })).toBe("QR scan hua · excess fare ₹15, bank se");
  });

  it("says nothing when nothing was paid and there is no card", () => {
    expect(tapOutLine({ media: "card", charged: 0, state: out })).toBeNull();
    expect(tapOutLine({ media: "card", charged: 20, state: out })).toBe("Kiraya ₹20");
  });
});
