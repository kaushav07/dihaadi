import { describe, expect, it } from "vitest";
import { metroHeader } from "./MetroPanels";

describe("metroHeader", () => {
  it("shows the card and the token when the Player holds both", () => {
    expect(metroHeader(100, true)).toBe("Smart Card: ₹100 · Token: aapke paas hai");
  });

  it("shows either alone, or neither", () => {
    expect(metroHeader(100, false)).toBe("Smart Card: ₹100");
    expect(metroHeader(null, true)).toBe("Token: aapke paas hai");
    expect(metroHeader(null, false)).toBe("Na card, na token");
  });
});
