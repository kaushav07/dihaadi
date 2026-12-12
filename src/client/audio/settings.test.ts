import { describe, expect, it } from "vitest";
import { AUDIO_KEY, busGain, DEFAULT_AUDIO, loadAudio, saveAudio } from "./settings";

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

describe("audio settings", () => {
  it("starts quiet: low volumes and no speech", () => {
    const s = loadAudio(memory());
    expect(s).toEqual(DEFAULT_AUDIO);
    expect(s.muted).toBe(false);
    expect(s.speech).toBe(false);
    for (const v of [s.master, s.music, s.ambience, s.effects]) expect(v).toBeLessThanOrEqual(0.6);
  });

  it("saves and loads what the Player set", () => {
    const m = memory();
    saveAudio({ ...DEFAULT_AUDIO, muted: true, music: 0.1, speech: true }, m);
    expect(m.data.has(AUDIO_KEY)).toBe(true);
    expect(loadAudio(m)).toEqual({ ...DEFAULT_AUDIO, muted: true, music: 0.1, speech: true });
  });

  it("clamps volumes and drops junk, keeping defaults for the rest", () => {
    const m = memory();
    m.setItem(AUDIO_KEY, JSON.stringify({ master: 4, effects: -1, ambience: "loud", muted: "yes", extra: 1 }));
    expect(loadAudio(m)).toEqual({ ...DEFAULT_AUDIO, master: 1, effects: 0 });
  });

  it("shrugs off broken storage and bad JSON", () => {
    const m = memory();
    m.setItem(AUDIO_KEY, "{nope");
    expect(loadAudio(m)).toEqual(DEFAULT_AUDIO);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadAudio(broken)).toEqual(DEFAULT_AUDIO);
    expect(() => saveAudio(DEFAULT_AUDIO, broken)).not.toThrow();
    expect(loadAudio(null)).toEqual(DEFAULT_AUDIO);
  });

  it("works out each bus's gain from master and mute", () => {
    const s = { ...DEFAULT_AUDIO, master: 0.5, music: 0.4 };
    expect(busGain(s, "music")).toBeCloseTo(0.2);
    expect(busGain(s, "master")).toBeCloseTo(0.5);
    expect(busGain({ ...s, muted: true }, "music")).toBe(0);
  });
});
