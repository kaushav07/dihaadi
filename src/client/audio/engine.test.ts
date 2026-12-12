import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Layer } from "./ambience";
import type { Sfx } from "./effects";
import { SoundEngine } from "./engine";
import type { Cue } from "./festival";
import { DEFAULT_AUDIO } from "./settings";

/** Just enough of Web Audio to run the engine's graph building without a browser. */
function fakeContext() {
  let started = 0;
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const node = () => {
    const n: Record<string, unknown> = {
      gain: param(),
      frequency: param(),
      detune: param(),
      Q: param(),
      type: "",
      buffer: null,
      loop: false,
      connect: (to: unknown) => to,
      disconnect: vi.fn(),
      start: () => {
        started++;
      },
      stop: vi.fn(),
    };
    return n;
  };
  const ctx = {
    state: "running",
    currentTime: 1,
    sampleRate: 8000,
    destination: node(),
    createGain: node,
    createBiquadFilter: node,
    createOscillator: node,
    createBufferSource: node,
    createBuffer: (_c: number, length: number, sampleRate: number) => ({
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length),
    }),
    suspend: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
  };
  return { ctx: ctx as unknown as AudioContext, started: () => started };
}

describe("the sound engine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds every ambience layer and festival cue, and lets them go", () => {
    const { ctx, started } = fakeContext();
    const engine = new SoundEngine(ctx, DEFAULT_AUDIO);
    const layers: Layer[] = [
      "traffic",
      "horns",
      "crowd",
      "birds",
      "crickets",
      "hall",
      "rumble",
      "ac",
      "keys",
      "muzak",
      "fan",
      "rain",
    ];
    engine.setMix(Object.fromEntries(layers.map((l) => [l, 0.5])));
    for (const cue of ["bells", "dhol", "garba", "chimes"] as Cue[]) {
      engine.setCue(cue);
      vi.advanceTimersByTime(20_000);
    }
    expect(started()).toBeGreaterThan(50);
    engine.setMix({});
    engine.setCue(null);
    vi.advanceTimersByTime(5_000);
    const before = started();
    vi.advanceTimersByTime(30_000);
    expect(started()).toBe(before);
  });

  it("plays every effect, and none when muted", () => {
    const { ctx, started } = fakeContext();
    const engine = new SoundEngine(ctx, DEFAULT_AUDIO);
    for (const s of ["tap", "upi", "credit", "door", "step", "chai", "ping", "gig", "chime", "stamp", "dhol"] as Sfx[])
      expect(engine.play(s)).toBeGreaterThan(0);
    const played = started();
    engine.apply({ ...DEFAULT_AUDIO, muted: true });
    expect(engine.play("upi")).toBe(0);
    expect(started()).toBe(played);
  });
});
