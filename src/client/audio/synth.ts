/**
 * Small Web Audio building blocks shared by the ambience, effects and music: a noise buffer,
 * envelopes and a bell. Everything is generated here; there are no samples.
 */

let noise: AudioBuffer | null = null;

/** Two seconds of white noise, made once and looped from random points. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const length = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noise = buf;
  return buf;
}

/** Looping noise, started now from a random point (so two layers never line up). */
export function noiseLoop(ctx: BaseAudioContext): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.start(ctx.currentTime, Math.random() * 1.9);
  return src;
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  return f;
}

export function gain(ctx: BaseAudioContext, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

/** Chains nodes left to right and returns the last. */
export function chain(...nodes: AudioNode[]): AudioNode {
  for (let i = 0; i < nodes.length - 1; i++) (nodes[i] as AudioNode).connect(nodes[i + 1] as AudioNode);
  return nodes.at(-1) as AudioNode;
}

/** A slow wobble added to a parameter: a sine LFO at `rate` Hz swinging it by `depth`. */
export function wobble(ctx: BaseAudioContext, param: AudioParam, rate: number, depth: number): OscillatorNode {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = rate;
  const amount = gain(ctx, depth);
  lfo.connect(amount).connect(param);
  lfo.start();
  return lfo;
}

/** A gain node that rises fast and dies away: the shape of a pluck, a tap or a bell partial. */
export function envelope(ctx: BaseAudioContext, at: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  return g;
}

/** A tone with an envelope, into `out`. */
export function tone(
  ctx: BaseAudioContext,
  out: AudioNode,
  at: number,
  freq: number,
  opts: { type?: OscillatorType; peak?: number; attack?: number; decay?: number; to?: number } = {},
): void {
  const { type = "sine", peak = 0.3, attack = 0.005, decay = 0.2, to } = opts;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  const env = envelope(ctx, at, peak, attack, decay);
  osc.connect(env).connect(out);
  osc.start(at);
  osc.stop(at + attack + decay + 0.05);
}

/** A short burst of filtered noise: a click, a tap, a hand clap, a crackle. */
export function burst(
  ctx: BaseAudioContext,
  out: AudioNode,
  at: number,
  opts: { type?: BiquadFilterType; freq?: number; q?: number; peak?: number; decay?: number } = {},
): void {
  const { type = "highpass", freq = 2000, q = 0.7, peak = 0.3, decay = 0.03 } = opts;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const env = envelope(ctx, at, peak, 0.002, decay);
  src
    .connect(filter(ctx, type, freq, q))
    .connect(env)
    .connect(out);
  src.start(at, Math.random() * 1.5);
  src.stop(at + decay + 0.05);
}

/** A bell: a few inharmonic sine partials dying away at different speeds. */
export function bell(ctx: BaseAudioContext, out: AudioNode, at: number, freq: number, peak = 0.2, length = 2): void {
  tone(ctx, out, at, freq, { peak, decay: length });
  tone(ctx, out, at, freq * 2.76, { peak: peak * 0.35, decay: length * 0.4 });
  tone(ctx, out, at, freq * 5.4, { peak: peak * 0.15, decay: length * 0.15 });
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)] as T;
}

/** A note's frequency from its MIDI number (69 = A4 = 440 Hz). */
export function midi(n: number): number {
  return 440 * 2 ** ((n - 69) / 12);
}
