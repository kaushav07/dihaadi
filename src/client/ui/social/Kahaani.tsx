import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { claimChapter, fetchStory, type StoryState } from "../../net/social";
import { toast } from "../../toasts";
import "./Social.css";

/** "Kahaani": the main story. The chapter on now, its scene and goal, and the road so far. */
export function Kahaani({ bridge }: { bridge: Bridge }) {
  const [state, setState] = useState<StoryState | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => void fetchStory().then(setState);
  useEffect(load, []);

  async function claim() {
    setBusy(true);
    const r = await claimChapter();
    setBusy(false);
    if (r.ok) {
      toast(`${String(r.body.outro)} +₹${String(r.body.reward)}`, "gold", "📖");
      bridge.emit("life:changed", undefined);
    } else toast("Abhi goal pura nahi hua.", "pink", "⏳");
    load();
  }

  if (!state) return <p class="so-empty">Kahaani khul rahi hai…</p>;
  const ch = state.current;
  return (
    <div class="so">
      {ch ? (
        <section>
          <h3>
            Chapter {ch.n}: {ch.title}
          </h3>
          <article class="so-card">
            <small>📍 {ch.where}</small>
            <ul class="so-scene">
              {ch.scene.map((l) => (
                <li key={l.text}>
                  <b>{l.who}:</b> {l.text}
                </li>
              ))}
            </ul>
          </article>
          <article class={ch.met ? "so-card so-done" : "so-card so-here"}>
            <strong>Goal</strong>
            <span>{ch.goal.text}</span>
            {ch.progress.map((p, i) => (
              <div key={i} class="so-bar" title={`${p.have}/${p.need}`}>
                <i style={{ width: `${p.need ? Math.round((p.have / p.need) * 100) : 100}%` }} />
              </div>
            ))}
            <small>Inaam ₹{ch.reward}</small>
            {ch.met && (
              <div class="so-actions">
                <button type="button" class="so-btn so-btn-go" disabled={busy} onClick={() => void claim()}>
                  Chapter pura karo
                </button>
              </div>
            )}
          </article>
        </section>
      ) : (
        <p class="so-empty">Kahaani yahin tak. Abhi ke liye. Dilli mein kahaaniyan khatam nahi hoti.</p>
      )}
      <section>
        <h3>Ab tak</h3>
        {state.chapters.map((c) => (
          <div key={c.n} class={c.done ? "so-check so-check-on" : "so-check"}>
            <span>{c.done ? "✓" : c.n === ch?.n ? "▶" : "·"}</span>
            <span>
              {c.n}. {c.title}
              <small>{c.where}</small>
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
