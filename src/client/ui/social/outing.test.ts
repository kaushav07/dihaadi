import { describe, expect, it } from "vitest";
import { EMBLEM_ORDER } from "../../../shared/world/emblems";
import { emblemStyle, speakerLabel } from "./outing";

describe("emblemStyle", () => {
  it("shows the dhaba's emblem from the sheet, scaled", () => {
    const frame = EMBLEM_ORDER.indexOf("sohnasadak");
    const style = emblemStyle("sohnasadak", 2);
    expect(style?.width).toBe("32px");
    expect(style?.backgroundPosition).toBe(`-${(frame % 8) * 32}px -${Math.floor(frame / 8) * 32}px`);
    expect(style?.backgroundSize).toBe(`256px ${Math.ceil(EMBLEM_ORDER.length / 8) * 32}px`);
  });

  it("shows the first emblem at the sheet's corner", () => {
    expect(emblemStyle(EMBLEM_ORDER[0] as string, 1)?.backgroundPosition).toBe("-0px -0px");
  });

  it("is null for an emblem that does not exist", () => {
    expect(emblemStyle("nope")).toBeNull();
  });
});

describe("speakerLabel", () => {
  it("names the friend and the Player, and leaves narration unlabelled", () => {
    expect(speakerLabel("friend", "Ritika")).toBe("Ritika");
    expect(speakerLabel("you", "Ritika")).toBe("Aap");
    expect(speakerLabel("place", "Ritika")).toBeNull();
  });
});
