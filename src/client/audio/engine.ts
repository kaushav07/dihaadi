import type { Layer, Mix } from "./ambience";
import { playSfx, type Sfx } from "./effects";
import type { Cue } from "./festival";
import { type LayerVoice, startLayer } from "./layers";
import { type CueVoice, startCue } from "./music";
import { type AudioSettings, busGain } from "./settings";

/** Seconds to fade ambience and music in or out, so moving between places is a crossfade. */
const FADE = 1.8;
/** The mall's pad is music, so it follows the music slider. */
const MUSIC_LAYERS = new Set<Layer>(["muzak"]);
/** Festival music sits under the ambience, not over it. */
const CUE_LEVEL = 0.55;

/**
 * The sound engine: an AudioContext with master, music, ambience and effects buses. Loaded on
 * the first tap or key (browsers refuse to start audio before one) as its own chunk.
 */
export class SoundEngine {
  readonly ctx: AudioContext;
  private master: GainNode;
  private buses: Record<"music" | "ambience" | "effects", GainNode>;
  private layers = new Map<Layer, { voice: LayerVoice; stopTimer?: ReturnType<typeof setTimeout> }>();
  private cue: { name: Cue; voice: CueVoice } | null = null;
  private settings: AudioSettings;

  constructor(ctx: AudioContext, settings: AudioSettings) {
    this.ctx = ctx;
    this.settings = settings;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    const bus = () => {
      const g = ctx.createGain();
      g.connect(this.master);
      return g;
    };
    this.buses = { music: bus(), ambience: bus(), effects: bus() };
    this.apply(settings);
  }

  /** New volumes or mute: glide to them rather than jump. */
  apply(settings: AudioSettings): void {
    this.settings = settings;
    const t = this.ctx.currentTime;
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.05);
    set(this.master, busGain(settings, "master"));
    set(this.buses.music, settings.music);
    set(this.buses.ambience, settings.ambience);
    set(this.buses.effects, settings.effects);
  }

  /** Crossfades the ambience to a new mix: new layers fade in, missing ones fade out and stop. */
  setMix(mix: Mix): void {
    const t = this.ctx.currentTime;
    const names = new Set<Layer>([...this.layers.keys(), ...(Object.keys(mix) as Layer[])]);
    for (const name of names) {
      const level = mix[name] ?? 0;
      let entry = this.layers.get(name);
      if (level > 0 && !entry) {
        const bus = MUSIC_LAYERS.has(name) ? this.buses.music : this.buses.ambience;
        entry = { voice: startLayer(this.ctx, name, bus) };
        this.layers.set(name, entry);
      }
      if (!entry) continue;
      if (entry.stopTimer) {
        clearTimeout(entry.stopTimer);
        entry.stopTimer = undefined;
      }
      const g = entry.voice.out.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(level, t + FADE);
      if (level === 0) {
        const done = entry;
        entry.stopTimer = setTimeout(
          () => {
            done.voice.stop();
            if (this.layers.get(name) === done) this.layers.delete(name);
          },
          (FADE + 0.2) * 1000,
        );
      }
    }
  }

  /** Starts a festival cue (fading out the last one), or fades music out for null. */
  setCue(cue: Cue | null): void {
    if (this.cue?.name === cue) return;
    const t = this.ctx.currentTime;
    const old = this.cue;
    if (old) {
      const g = old.voice.out.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + FADE);
      setTimeout(() => old.voice.stop(), (FADE + 0.2) * 1000);
      this.cue = null;
    }
    if (!cue) return;
    const voice = startCue(this.ctx, cue, this.buses.music);
    voice.out.gain.setValueAtTime(0, t);
    voice.out.gain.linearRampToValueAtTime(CUE_LEVEL, t + FADE * 2);
    this.cue = { name: cue, voice };
  }

  /** Plays an effect; returns its length in seconds (0 when muted or paused). */
  play(sfx: Sfx): number {
    if (this.settings.muted || this.ctx.state !== "running") return 0;
    return playSfx(this.ctx, this.buses.effects, sfx);
  }

  suspend(): void {
    if (this.ctx.state === "running") void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }
}

/** Makes the engine, or null where Web Audio is missing. Call from inside a user gesture. */
export function createEngine(settings: AudioSettings): SoundEngine | null {
  const Ctor =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    const ctx = new Ctor({ latencyHint: "playback" });
    if (ctx.state === "suspended") void ctx.resume();
    return new SoundEngine(ctx, settings);
  } catch {
    return null;
  }
}
