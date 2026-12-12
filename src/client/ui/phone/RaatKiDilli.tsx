import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { toast } from "../../toasts";
import "./Economy.css";

type Result = { outcome: "passed" | "completed" | "wrong" | "unlucky"; text: string };

/**
 * Raat ki Dilli. Night-only text adventures, one picked from the story list: the Nauvi Chitthi
 * (nine legends of Delhi) and the Aakhri Show (four old malls, pure fiction). One choice a
 * chapter and one chapter a night per story, opened by the night (game 23:00 to 04:00).
 */
export function RaatKiDilli({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Result | null>(null);
  const [pick, setPick] = useState("nauvi");
  if (!v) return <p class="phone-soon">Raat ho rahi hai…</p>;
  const stories = v.horror.stories;
  const h = stories.find((x) => x.id === pick) ?? (stories[0] as (typeof stories)[number]);

  async function choose(choice: string) {
    setBusy(true);
    try {
      const res = await act("/horror/attempt", { choice, story: h.id });
      if (!res.ok) {
        toast(errorText(res.error), "pink", "🌙");
        return;
      }
      const r = res.view.horrorResult as Result;
      setLast(r);
      bridge.emit("life:changed", undefined);
      if (r.outcome === "completed") toast(`${h.name} poori! ${h.stampName} stamp mila.`, "green", "👑");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="ec">
      <div class="ec-card">
        {stories.map((x) => (
          <button
            key={x.id}
            type="button"
            class="ec-btn"
            aria-pressed={x.id === h.id}
            style={{ fontWeight: x.id === h.id ? "bold" : "normal" }}
            onClick={() => {
              setPick(x.id);
              setLast(null);
            }}
          >
            {x.name}
            {x.done ? " (aaj ho chuki)" : ""}
          </button>
        ))}
      </div>
      <div class="ec-card">
        <strong>Raat ki Dilli: {h.name}</strong>
        <p>
          Chapter {Math.min(h.chapter + 1, h.total)} of {h.total}. Ek raat, ek kahani. Galti hui toh sab shuru se.
        </p>
        {h.title ? <p>Khitaab: {h.title}</p> : null}
      </div>
      {last ? (
        <div class="ec-card">
          <p>{last.text}</p>
        </div>
      ) : null}
      {h.locked ? (
        <div class="ec-card">
          <p>{h.locked}.</p>
        </div>
      ) : h.done ? (
        <div class="ec-card">
          <p>Aaj raat ki kahani ho chuki. Agli raat aana.</p>
        </div>
      ) : h.current ? (
        <div class="ec-card">
          <strong>{h.current.place}</strong>
          <p>{h.current.story}</p>
          {h.current.choices.map((c) => (
            <button key={c.id} type="button" class="ec-btn" disabled={busy} onClick={() => void choose(c.id)}>
              {c.text}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
