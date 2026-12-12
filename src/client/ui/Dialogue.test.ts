import { describe, expect, it } from "vitest";
import { dialogueKey } from "./Dialogue";

describe("dialogueKey", () => {
  it("closes on Escape", () => {
    expect(dialogueKey("Escape")).toBe("close");
  });

  it("advances on Space, Enter and E", () => {
    for (const k of [" ", "Enter", "e", "E"]) expect(dialogueKey(k)).toBe("advance");
  });

  it("ignores other keys", () => {
    expect(dialogueKey("ArrowUp")).toBeNull();
    expect(dialogueKey("q")).toBeNull();
  });
});
