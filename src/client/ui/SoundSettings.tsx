import { useEffect, useState } from "preact/hooks";
import { audioSettings, onAudioSettings, setAudioSettings, sfx } from "../audio";
import type { AudioSettings } from "../audio/settings";
import "./SoundSettings.css";

const SLIDERS: { key: "master" | "music" | "ambience" | "effects"; label: string; hint: string }[] = [
  { key: "master", label: "Volume", hint: "Sab kuch" },
  { key: "ambience", label: "Ambience", hint: "Traffic, bazaar, birds, baarish" },
  { key: "music", label: "Music", hint: "Festivals, mall muzak" },
  { key: "effects", label: "Effects", hint: "Taps, UPI ding, chimes" },
];

/** Sound in the phone's Settings: mute, a slider per bus, and spoken metro announcements. */
export function SoundSettings() {
  const [s, setS] = useState<AudioSettings>(audioSettings);
  useEffect(() => onAudioSettings(setS), []);

  return (
    <section class="sound-settings" aria-label="Sound">
      <label class="sound-row sound-toggle">
        <span>{s.muted ? "🔇" : "🔊"} Sound</span>
        <input
          type="checkbox"
          checked={!s.muted}
          onChange={(e) => setAudioSettings({ muted: !e.currentTarget.checked })}
        />
      </label>
      {SLIDERS.map(({ key, label, hint }) => (
        <label key={key} class="sound-row">
          <span>
            {label} <small>{hint}</small>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(s[key] * 100)}
            disabled={s.muted}
            onInput={(e) => setAudioSettings({ [key]: Number(e.currentTarget.value) / 100 })}
            onChange={() => sfx("ping")}
          />
        </label>
      ))}
      <label class="sound-row sound-toggle">
        <span>
          🗣️ Read metro announcements aloud <small>Uses your browser's voice</small>
        </span>
        <input
          type="checkbox"
          checked={s.speech}
          disabled={s.muted}
          onChange={(e) => setAudioSettings({ speech: e.currentTarget.checked })}
        />
      </label>
    </section>
  );
}
