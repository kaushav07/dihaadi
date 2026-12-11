import { describe, expect, it } from "vitest";
import { addGameMinutes } from "../shared/clock";
import { cheerUp, moodNow } from "./mood";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("mood", () => {
  it("lasts a few World Clock hours, then wears off", () => {
    const s = memory();
    const now = Date.UTC(2027, 4, 1);
    cheerUp("Mast", "😄", 3, now, s);
    expect(moodNow(now, s)?.label).toBe("Mast");
    expect(moodNow(addGameMinutes(now, 170), s)).not.toBeNull();
    expect(moodNow(addGameMinutes(now, 190), s)).toBeNull();
  });

  it("shrugs off rubbish in storage", () => {
    const s = memory();
    s.setItem("dihaadi.mood", "{nope");
    expect(moodNow(0, s)).toBeNull();
    expect(moodNow(0, memory())).toBeNull();
  });
});
