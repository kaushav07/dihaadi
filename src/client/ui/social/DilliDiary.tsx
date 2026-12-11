import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { type CollectionsState, claimBadge, fetchCollections } from "../../net/social";
import { toast } from "../../toasts";
import "./Social.css";

/** "Dilli Diary": the Dilli ka Khana checklist, the metro collector and every badge, with progress. */
export function DilliDiary({ bridge }: { bridge: Bridge }) {
  const [state, setState] = useState<CollectionsState | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => void fetchCollections().then(setState);
  useEffect(load, []);

  async function claim(id: string) {
    setBusy(true);
    const r = await claimBadge(id);
    setBusy(false);
    if (r.ok) {
      toast(`Naya title: ${String(r.body.title)}! +₹${String(r.body.reward)}`, "gold", "🏅");
      bridge.emit("life:changed", undefined);
    } else toast("Abhi nahi.", "pink", "⏳");
    load();
  }

  if (!state) return <p class="so-empty">Diary khul rahi hai…</p>;
  const eaten = state.dishes.filter((d) => d.eaten).length;
  const metro = state.badges.filter((b) => b.id.startsWith("metro:"));
  const others = state.badges.filter((b) => !b.id.startsWith("metro:"));

  const badge = (b: CollectionsState["badges"][number]) => (
    <article key={b.id} class={b.claimed ? "so-card so-done" : "so-card"}>
      <strong>
        {b.claimed ? "🏅 " : ""}
        {b.name}
      </strong>
      <span>{b.todo}</span>
      <div class="so-bar" title={`${b.have}/${b.need}`}>
        <i style={{ width: `${Math.round((b.have / b.need) * 100)}%` }} />
      </div>
      <small>
        {b.have}/{b.need} · {b.claimed ? `Title: ${b.title}` : `Inaam ₹${b.reward} + "${b.title}"`}
      </small>
      {b.met && !b.claimed && (
        <div class="so-actions">
          <button type="button" class="so-btn so-btn-go" disabled={busy} onClick={() => void claim(b.id)}>
            Inaam lo
          </button>
        </div>
      )}
    </article>
  );

  return (
    <div class="so">
      <section>
        <h3>
          Dilli ka Khana ({eaten}/{state.dishes.length})
        </h3>
        {state.dishes.map((d) => (
          <div key={d.id} class={d.eaten ? "so-check so-check-on" : "so-check"}>
            <span>{d.emoji}</span>
            <span>
              {d.dish}
              <small>{d.spot}</small>
            </span>
            <span>{d.eaten ? "✓" : ""}</span>
          </div>
        ))}
      </section>
      <section>
        <h3>Badges</h3>
        {others.map(badge)}
      </section>
      <section>
        <h3>Metro collector ({state.stations} stations)</h3>
        {metro.map(badge)}
      </section>
    </div>
  );
}
