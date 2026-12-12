import { describe, expect, it } from "vitest";
import { staleAfter } from "./Work";

describe("staleAfter", () => {
  it("drops an item the server no longer has open, back to a fresh inbox", () => {
    expect(staleAfter(409, "already_done")).toBe(true);
    expect(staleAfter(410, "deadline_passed")).toBe(true);
    expect(staleAfter(404, "unknown_item")).toBe(true);
  });

  it("keeps the item open while the Player is in class, so the reason stays on screen", () => {
    expect(staleAfter(409, "in_class")).toBe(false);
    expect(staleAfter(500, undefined)).toBe(false);
  });
});
