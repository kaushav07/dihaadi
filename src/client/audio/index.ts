import { dayHere } from "../game/world-day";
import { onToasts, toast } from "../toasts";
import type { Spot } from "./ambience";
import { type Announcement, caption } from "./announce";
import type { Sfx } from "./effects";
import type { SoundEngine } from "./engine";
import { soundscape } from "./scape";
import { type AudioSettings, loadAudio, saveAudio } from "./settings";

/**
 * The game's sound, as the scenes and UI see it. This file is small and loads with the shell; the
 * engine (Web Audio synths) loads as its own chunk on the Player's first tap or key, since
 * browsers will not start audio before one. Until then calls are cheap no-ops (the place is
 * remembered, so the right ambience starts with the engine).
 */

let settings: AudioSettings = loadAudio();
const settingListeners = new Set<(s: AudioSettings) => void>();
let engine: SoundEngine | null = null;
let loading = false;
/** Where the Player is: the spot's sound and the street (`kind:id`) whose day it uses. */
let place: { spot: Spot; placeKey: string | null } = { spot: "map", placeKey: null };
/** No notification ping until then: an announcement or a louder sound just played. */
let quietUntil = 0;

export function audioSettings(): AudioSettings {
  return settings;
}

export function onAudioSettings(listener: (s: AudioSettings) => void): () => void {
  settingListeners.add(listener);
  return () => settingListeners.delete(listener);
}

/** Changes and saves the sound settings. */
export function setAudioSettings(patch: Partial<AudioSettings>): void {
  settings = { ...settings, ...patch };
  saveAudio(settings);
  for (const l of settingListeners) l(settings);
  if (!engine) return;
  engine.apply(settings);
  if (settings.muted) engine.suspend();
  else if (!document.hidden) engine.resume();
  if (settings.muted || !settings.speech) stopSpeech();
}

function refresh(): void {
  if (!engine) return;
  const s = soundscape(place.spot, dayHere(place.placeKey));
  engine.setMix(s.mix);
  engine.setCue(s.cue);
}

/** The Player is now somewhere else: crossfade to its ambience (and the day's festival music). */
export function setSoundPlace(spot: Spot, placeKey: string | null = null): void {
  place = { spot, placeKey };
  refresh();
}

/** Plays a short effect, if sound is on. */
export function sfx(name: Sfx): void {
  const length = engine?.play(name) ?? 0;
  if (length > 0.3) quietUntil = Math.max(quietUntil, Date.now() + length * 1000);
}

function stopSpeech(): void {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

function speak(a: Announcement): void {
  if (typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") return;
  stopSpeech();
  const voices = speechSynthesis.getVoices();
  for (const [text, lang] of [
    [a.hi, "hi-IN"],
    [a.en, "en-IN"],
  ] as const) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.volume = Math.min(1, settings.master * settings.effects * 2);
    speechSynthesis.speak(u);
  }
}

/**
 * A metro announcement: the chime, the words as a caption (always, sound or not), and read aloud
 * only if the Player turned that on.
 */
export function announce(a: Announcement): void {
  quietUntil = Date.now() + 4000;
  toast(caption(a), "blue", "📢");
  const chime = engine?.play("chime") ?? 0;
  if (chime > 0 && settings.speech && !settings.muted) setTimeout(() => speak(a), chime * 1000);
}

async function unlock(): Promise<void> {
  if (engine) {
    // iOS wants resume() inside a gesture: a later tap brings a stalled context back.
    if (!settings.muted && !document.hidden) engine.resume();
    return;
  }
  if (loading) return;
  loading = true;
  try {
    const { createEngine } = await import("./engine");
    engine = createEngine(settings);
  } catch {
    engine = null;
  }
  if (!engine) return;
  if (settings.muted) engine.suspend();
  refresh();
}

let installed = false;

/** Hooks the sound up to the page: first gesture, tab visibility, button taps, toast pings. */
export function installAudio(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const gesture = () => void unlock();
  for (const type of ["pointerdown", "keydown", "touchend"])
    addEventListener(type, gesture, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!engine) return;
    if (document.hidden) {
      engine.suspend();
      stopSpeech();
    } else if (!settings.muted) engine.resume();
  });
  // A soft tap on every button in the UI.
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target as Element | null;
      if (target?.closest?.("#ui button, #ui [role='button']")) sfx("tap");
    },
    { capture: true, passive: true },
  );
  // A ping for news, not more than every few seconds and not over an announcement.
  let lastId = 0;
  onToasts((list) => {
    const newest = list[0];
    if (!newest || newest.id <= lastId) return;
    lastId = newest.id;
    if (Date.now() < quietUntil) return;
    quietUntil = Date.now() + 3000;
    engine?.play("ping");
  });
  // Night falls, the rain starts: the ambience follows the World Clock while the Player stands still.
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 30_000);
}
