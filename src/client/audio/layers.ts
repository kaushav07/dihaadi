import type { Layer } from "./ambience";
import { bell, burst, chain, filter, gain, midi, noiseLoop, pick, rand, tone, wobble } from "./synth";

/** One playing ambience loop: everything it makes goes into `out`, whose gain the mixer fades. */
export type LayerVoice = { out: GainNode; stop(): void };

type Stoppable = { stop(): void };

/**
 * Something that happens now and then (a horn, a bird, a burst of typing): `fire` plays one at
 * a context time, `gap` says how many seconds until the next. Nothing fires while the context is
 * suspended, so a hidden tab does not save up a pile of horns for later.
 */
function every(ctx: AudioContext, gap: () => number, fire: (at: number) => void): Stoppable {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let live = true;
  const next = () => {
    if (!live) return;
    timer = setTimeout(() => {
      if (ctx.state === "running") fire(ctx.currentTime + 0.05);
      next();
    }, gap() * 1000);
  };
  next();
  return {
    stop: () => {
      live = false;
      clearTimeout(timer);
    },
  };
}

/** Steady noise through filters: traffic, a hall, a fan, rain. */
function wash(ctx: AudioContext, out: AudioNode, nodes: AudioNode[], level: number): Stoppable[] {
  const src = noiseLoop(ctx);
  chain(src, ...nodes, gain(ctx, level), out);
  return [src];
}

function build(ctx: AudioContext, layer: Layer, out: GainNode): Stoppable[] {
  switch (layer) {
    case "traffic": {
      const lp = filter(ctx, "lowpass", 320);
      // Cars passing: the low roar opens and closes.
      return [...wash(ctx, out, [lp], 1.1), wobble(ctx, lp.frequency, 0.11, 120)];
    }
    case "horns":
      return [
        every(
          ctx,
          () => rand(5, 16),
          (at) => {
            // A distant two-tone pom, sometimes twice.
            const bp = filter(ctx, "bandpass", 900, 1.2);
            bp.connect(out);
            const base = rand(380, 520);
            const times = Math.random() < 0.4 ? 2 : 1;
            for (let i = 0; i < times; i++) {
              const t = at + i * 0.22;
              const len = rand(0.12, 0.3);
              tone(ctx, bp, t, base, { type: "square", peak: 0.05, attack: 0.01, decay: len });
              tone(ctx, bp, t, base * 1.26, { type: "square", peak: 0.04, attack: 0.01, decay: len });
            }
          },
        ),
      ];
    case "crowd": {
      // Murmur: two speech-ish bands swelling out of step.
      const stops: Stoppable[] = [];
      for (const [freq, q, rate] of [
        [450, 1.4, 0.31],
        [1100, 2, 0.47],
        [750, 1.8, 0.23],
      ] as const) {
        const g = gain(ctx, 0.4);
        stops.push(...wash(ctx, out, [filter(ctx, "bandpass", freq, q), g], 0.9));
        stops.push(wobble(ctx, g.gain, rate, 0.3));
      }
      return stops;
    }
    case "birds":
      return [
        every(
          ctx,
          () => rand(0.8, 3.5),
          (at) => {
            const base = rand(2400, 4200);
            const notes = Math.floor(rand(2, 6));
            for (let i = 0; i < notes; i++) {
              const t = at + i * rand(0.07, 0.14);
              tone(ctx, out, t, base * rand(0.9, 1.15), { peak: 0.05, decay: 0.06, to: base * rand(1.1, 1.4) });
            }
          },
        ),
      ];
    case "crickets": {
      const chirp = (pitch: number) =>
        every(
          ctx,
          () => rand(0.6, 1.8),
          (at) => {
            for (let i = 0; i < 3; i++) tone(ctx, out, at + i * 0.045, pitch, { peak: 0.025, decay: 0.025 });
          },
        );
      return [chirp(4300), chirp(4700)];
    }
    case "hall":
      return wash(ctx, out, [filter(ctx, "lowpass", 260), filter(ctx, "highpass", 60)], 0.8);
    case "rumble": {
      const lp = filter(ctx, "lowpass", 90);
      const g = gain(ctx, 0.8);
      return [...wash(ctx, out, [lp, g], 1.4), wobble(ctx, g.gain, 0.05, 0.6)];
    }
    case "ac": {
      const hum = ctx.createOscillator();
      hum.frequency.value = 100;
      chain(hum, gain(ctx, 0.02), out);
      hum.start();
      return [...wash(ctx, out, [filter(ctx, "bandpass", 220, 0.5)], 0.5), hum];
    }
    case "keys":
      return [
        every(
          ctx,
          () => rand(1.5, 6),
          (at) => {
            const clicks = Math.floor(rand(3, 12));
            let t = at;
            for (let i = 0; i < clicks; i++) {
              burst(ctx, out, t, { freq: rand(2500, 4000), peak: rand(0.04, 0.08), decay: 0.015 });
              t += rand(0.07, 0.2);
            }
          },
        ),
      ];
    case "muzak": {
      // A slow major-seventh pad, the kind a mall plays without anyone choosing it.
      const lp = filter(ctx, "lowpass", 1100);
      lp.connect(out);
      const chords = [
        [60, 64, 67, 71],
        [57, 60, 64, 67],
        [53, 57, 60, 64],
        [55, 59, 62, 65],
      ];
      let i = 0;
      const playChord = (at: number) => {
        for (const n of chords[i % chords.length] as number[]) {
          const osc = ctx.createOscillator();
          osc.type = "triangle";
          osc.frequency.value = midi(n);
          osc.detune.value = rand(-6, 6);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(0.05, at + 1.2);
          g.gain.linearRampToValueAtTime(0.0001, at + 4.4);
          osc.connect(g).connect(lp);
          osc.start(at);
          osc.stop(at + 4.5);
        }
        // Now and then, a soft bell over the top.
        if (Math.random() < 0.4) bell(ctx, lp, at + 1, midi(pick([72, 74, 76, 79])), 0.03, 1.5);
        i++;
      };
      if (ctx.state === "running") playChord(ctx.currentTime + 0.05);
      return [every(ctx, () => 4, playChord)];
    }
    case "fan": {
      const g = gain(ctx, 0.8);
      return [...wash(ctx, out, [filter(ctx, "lowpass", 420), g], 0.9), wobble(ctx, g.gain, 1.4, 0.2)];
    }
    case "rain": {
      const g = gain(ctx, 0.8);
      return [
        ...wash(ctx, out, [filter(ctx, "highpass", 900), filter(ctx, "lowpass", 7000), g], 0.6),
        ...wash(ctx, out, [filter(ctx, "bandpass", 3000, 0.8)], 0.15),
        wobble(ctx, g.gain, 0.08, 0.15),
        every(
          ctx,
          () => rand(0.1, 0.5),
          (at) => burst(ctx, out, at, { type: "bandpass", freq: rand(1500, 4000), q: 3, peak: 0.05, decay: 0.02 }),
        ),
      ];
    }
  }
}

/** Starts a layer at silence; the mixer fades `out` up to its level. */
export function startLayer(ctx: AudioContext, layer: Layer, dest: AudioNode): LayerVoice {
  const out = gain(ctx, 0);
  out.connect(dest);
  const parts = build(ctx, layer, out);
  return {
    out,
    stop: () => {
      for (const p of parts) {
        try {
          p.stop();
        } catch {
          // Already stopped.
        }
      }
      out.disconnect();
    },
  };
}
