import { describe, expect, it } from "vitest";
import { buyLabel, eatLine, gainText } from "./ShopCounter";

describe("ShopCounter words", () => {
  it("watches a show, drinks a drink, eats food and takes goods", () => {
    expect(buyLabel({ kind: "show" })).toBe("Dekho");
    expect(buyLabel({ kind: "drink" })).toBe("Piyo");
    expect(buyLabel({ kind: "food" })).toBe("Khao");
    expect(buyLabel({ kind: "goods" })).toBe("Lo");
  });

  it("says a movie was watched, with what it did", () => {
    expect(eatLine({ name: "Movie", kind: "show", minutes: 120 })).toBe("Watched Movie (120 min).");
    expect(gainText({ bhookh: 0, energy: 15 })).toBe("+15 Energy");
  });
});
