import { describe, expect, it } from "vitest";
import { menuAt } from "../../shared/shop";
import { aisleItems, buyLabel, eatLine, gainText } from "./ShopCounter";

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

describe("aisleItems", () => {
  it("browses a mall shop aisle by aisle, or everything", () => {
    const menu = menuAt("mall:select-citywalk/Zara", { outlets: [], atHub: false });
    if (!menu?.aisles) throw new Error("no Zara menu");
    expect(aisleItems(menu, null)).toBe(menu.items);
    const first = menu.aisles[0];
    expect(aisleItems(menu, first?.name ?? "").map((i) => i.id)).toEqual(first?.items);
    expect(aisleItems(menu, "No such aisle")).toBe(menu.items);
  });
});

describe("aisle tab styles", () => {
  it("out-rank the app's `#ui button` and wrap, so the open aisle shows and none hides", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(new URL("./ShopCounter.css", import.meta.url), "utf8");
    expect(css).toMatch(/#ui \.shop-aisle \{/);
    expect(css).toMatch(/#ui \.shop-aisle-on \{[^}]*background: #2a9d8f/);
    expect(css).toMatch(/\.shop-aisles \{[^}]*flex-wrap: wrap/);
  });
});
