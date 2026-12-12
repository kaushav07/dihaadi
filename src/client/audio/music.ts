import type { Cue } from "./festival";
import { bell, burst, filter, gain, midi, pick, rand, tone } from "./synth";

/** A playing cue: `out` is faded by the engine; `stop` ends the scheduler. */
export type CueVoice = { out: GainNode; stop(): void };

/** How far ahead (seconds) notes are scheduled, and how often the scheduler wakes. */
const AHEAD = 0.4;
const WAKE_MS = 120;

/**
 * Runs a step sequencer: `step(i, at)` plays step `i` at context time `at`, steps `every` seconds
 * apart. Steps are queued a little ahead so timers jitter without the beat jittering.
 */
function sequence(ctx: AudioContext, every: number, step: (i: number, at: number) => void): () => void {
  let i = 0;
  let next = ctx.currentTime + 0.1;
  const timer = setInterval(() => {
    if (ctx.state !== "running") {
      // Paused (hidden tab): pick the beat up from now when it comes back.
      next = ctx.currentTime + 0.1;
      return;
    }
    while (next < ctx.currentTime + AHEAD) {
      step(i++, next);
      next += every;
    }
  }, WAKE_MS);
  return () => clearInterval(timer);
}

/** A dhol: the bass side's pitch-dropping thump. */
function dagga(ctx: AudioContext, out: AudioNode, at: number, peak = 0.35): void {
  tone(ctx, out, at, 150, { peak, decay: 0.28, to: 55 });
}

/** A dhol: the treble side's crack. */
function tilli(ctx: AudioContext, out: AudioNode, at: number, peak = 0.12): void {
  burst(ctx, out, at, { type: "bandpass", freq: 2600, q: 1.5, peak, decay: 0.06 });
  tone(ctx, out, at, 620, { type: "triangle", peak: peak * 0.6, decay: 0.07 });
}

function clap(ctx: AudioContext, out: AudioNode, at: number): void {
  for (const d of [0, 0.012, 0.024])
    burst(ctx, out, at + d, { type: "bandpass", freq: 1400, q: 1, peak: 0.1, decay: 0.05 });
}

const PENTATONIC = [72, 74, 76, 79, 81, 84, 86, 88];

function schedule(ctx: AudioContext, out: GainNode, cue: Cue): () => void {
  switch (cue) {
    case "bells": {
      // Diwali: temple-ish bells now and then, and a phuljhari fizzing (no bombs).
      return sequence(ctx, 0.25, (i, at) => {
        if (i % 8 === 0 || Math.random() < 0.06) bell(ctx, out, at, midi(pick(PENTATONIC)), 0.08, 2.4);
        if (i % 24 === 12) {
          const hp = filter(ctx, "highpass", 4500);
          hp.connect(out);
          const fizz = rand(1, 2);
          for (let k = 0; k < 40; k++)
            burst(ctx, hp, at + Math.random() * fizz, {
              type: "highpass",
              freq: 5000,
              peak: rand(0.02, 0.06),
              decay: 0.004,
            });
        }
      });
    }
    case "dhol": {
      // Holi (and Lohri): a bhangra-style chaal, eighth notes at about 100 bpm.
      const bass = [1, 0, 0, 1, 1, 0, 0, 0];
      const treble = [0, 0, 1, 0, 0, 1, 1, 1];
      return sequence(ctx, 0.3, (i, at) => {
        const s = i % 8;
        if (bass[s]) dagga(ctx, out, at);
        if (treble[s]) tilli(ctx, out, at);
      });
    }
    case "garba": {
      // Navratri: a lilting six-beat taali, bass on one and four, claps on three and six.
      return sequence(ctx, 0.22, (i, at) => {
        const s = i % 6;
        if (s === 0) dagga(ctx, out, at, 0.3);
        if (s === 3) dagga(ctx, out, at, 0.2);
        if (s === 2 || s === 5) clap(ctx, out, at);
        if (s !== 0) tilli(ctx, out, at, 0.04);
        // A soft tune over the top every couple of bars.
        if (i % 24 === 0)
          for (const [k, n] of [74, 76, 79, 76, 74, 72].entries())
            tone(ctx, out, at + k * 0.44, midi(n), { type: "triangle", peak: 0.04, attack: 0.03, decay: 0.4 });
      });
    }
    case "chimes":
      // Christmas and New Year: wind-chime bells, high and light.
      return sequence(ctx, 0.4, (i, at) => {
        if (Math.random() < 0.35) bell(ctx, out, at + rand(0, 0.2), midi(pick(PENTATONIC) + 12), 0.04, 1.6);
        if (i % 32 === 0)
          for (const [k, n] of [84, 88, 91, 96].entries()) bell(ctx, out, at + k * 0.18, midi(n), 0.05, 1.2);
      });
  }
}

/** Starts a cue at silence; the engine fades it in. */
export function startCue(ctx: AudioContext, cue: Cue, dest: AudioNode): CueVoice {
  const out = gain(ctx, 0);
  out.connect(dest);
  const end = schedule(ctx, out, cue);
  return {
    out,
    stop: () => {
      end();
      out.disconnect();
    },
  };
}
