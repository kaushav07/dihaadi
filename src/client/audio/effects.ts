import { bell, burst, filter, midi, rand, tone } from "./synth";

/** The game's little sounds. All short and soft. */
export type Sfx = "tap" | "upi" | "credit" | "door" | "step" | "chai" | "ping" | "gig" | "chime" | "stamp" | "dhol";

let stepPitch = false;

/** Plays one effect into `out` (the effects bus). Returns how long it lasts, in seconds. */
export function playSfx(ctx: AudioContext, out: AudioNode, sfx: Sfx): number {
  const t = ctx.currentTime + 0.01;
  switch (sfx) {
    case "tap":
      tone(ctx, out, t, 1100, { peak: 0.06, decay: 0.04 });
      return 0.05;
    case "upi":
      // Paid: a bright two-note "ding" like a shop's payment box, in its own notes.
      bell(ctx, out, t, midi(84), 0.12, 0.6);
      bell(ctx, out, t + 0.12, midi(91), 0.12, 0.9);
      return 1;
    case "credit":
      // Money in: three notes going up.
      for (const [i, n] of [79, 83, 86].entries()) bell(ctx, out, t + i * 0.09, midi(n), 0.08, 0.5);
      return 0.8;
    case "door":
      // A whoosh as it swings, then a soft knock as it settles.
      burst(ctx, out, t, { type: "bandpass", freq: 700, q: 0.8, peak: 0.12, decay: 0.25 });
      tone(ctx, out, t + 0.22, 110, { peak: 0.15, decay: 0.12, to: 70 });
      return 0.4;
    case "step": {
      stepPitch = !stepPitch;
      burst(ctx, out, t, { type: "lowpass", freq: stepPitch ? 500 : 420, peak: 0.05, decay: 0.04 });
      return 0.05;
    }
    case "chai": {
      // Pouring from a height (a gurgle of noise), then the glass set down.
      const bp = filter(ctx, "bandpass", 900, 4);
      bp.connect(out);
      for (let i = 0; i < 10; i++) {
        burst(ctx, bp, t + i * 0.06, { type: "lowpass", freq: rand(1200, 2200), peak: 0.1, decay: 0.08 });
      }
      tone(ctx, out, t + 0.75, 2600, { peak: 0.06, decay: 0.15 });
      tone(ctx, out, t + 0.75, 3900, { peak: 0.03, decay: 0.1 });
      return 1;
    }
    case "ping":
      tone(ctx, out, t, midi(88), { peak: 0.07, decay: 0.15 });
      tone(ctx, out, t + 0.1, midi(93), { peak: 0.07, decay: 0.25 });
      return 0.4;
    case "gig":
      // Order accepted: a quick rising arpeggio.
      for (const [i, n] of [72, 76, 79, 84].entries())
        tone(ctx, out, t + i * 0.07, midi(n), { type: "triangle", peak: 0.08, decay: 0.18 });
      return 0.5;
    case "dhol":
      // A baraat dhol beat: the deep dhumm of the bass side, then the sharp tilli stick.
      tone(ctx, out, t, 95, { peak: 0.22, decay: 0.22, to: 55 });
      burst(ctx, out, t + 0.12, { type: "highpass", freq: 2500, peak: 0.08, decay: 0.05 });
      return 0.3;
    case "chime":
      // The station chime before an announcement: three soft bells, falling.
      for (const [i, n] of [76, 72, 67].entries()) bell(ctx, out, t + i * 0.42, midi(n), 0.14, 1.4);
      return 1.3;
    case "stamp":
      // A Delhi Passport stamp: a soft thud of the rubber stamp, then two small bells rising.
      tone(ctx, out, t, midi(43), { peak: 0.05, decay: 0.09 });
      bell(ctx, out, t + 0.1, midi(79), 0.07, 0.9);
      bell(ctx, out, t + 0.26, midi(84), 0.06, 1.1);
      return 1;
  }
}
