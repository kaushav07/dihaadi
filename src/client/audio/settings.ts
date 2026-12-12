/**
 * The Player's sound settings, kept in this browser's localStorage (the server does not need
 * them). Storage can be missing or throw (private windows, blocked site data), so every read and
 * write is guarded and the game falls back to the quiet defaults.
 */
export const AUDIO_KEY = "dihaadi.audio";

export type Bus = "music" | "ambience" | "effects";

export type AudioSettings = {
  muted: boolean;
  /** 0-1 each. The buses are scaled by master. */
  master: number;
  music: number;
  ambience: number;
  effects: number;
  /** Read metro announcements aloud with the browser's speech voice (off: chime and caption only). */
  speech: boolean;
};

/** Low by default: the sound is there to notice, not to put up with. */
export const DEFAULT_AUDIO: AudioSettings = {
  muted: false,
  master: 0.5,
  music: 0.35,
  ambience: 0.4,
  effects: 0.5,
  speech: false,
};

type Store = Pick<Storage, "getItem" | "setItem">;

function store(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function volume(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function flag(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

export function loadAudio(s: Store | null = store()): AudioSettings {
  let raw: Record<string, unknown> = {};
  try {
    const text = s?.getItem(AUDIO_KEY);
    const parsed: unknown = text ? JSON.parse(text) : {};
    if (parsed && typeof parsed === "object") raw = parsed as Record<string, unknown>;
  } catch {
    // Unreadable: the defaults.
  }
  const d = DEFAULT_AUDIO;
  return {
    muted: flag(raw.muted, d.muted),
    master: volume(raw.master, d.master),
    music: volume(raw.music, d.music),
    ambience: volume(raw.ambience, d.ambience),
    effects: volume(raw.effects, d.effects),
    speech: flag(raw.speech, d.speech),
  };
}

export function saveAudio(settings: AudioSettings, s: Store | null = store()): void {
  try {
    s?.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered; the defaults come back next visit.
  }
}

/** The gain a bus plays at: its own volume times master, or nothing when muted. */
export function busGain(settings: AudioSettings, bus: Bus | "master"): number {
  if (settings.muted) return 0;
  return bus === "master" ? settings.master : settings.master * settings[bus];
}
