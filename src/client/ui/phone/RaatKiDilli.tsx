import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { toast } from "../../toasts";
import "./Economy.css";

type Result = { outcome: "passed" | "completed" | "wrong" | "unlucky"; text: string };

/**
 * Raat ki Dilli: the Nauvi Chitthi. A night-only text adventure, nine legends of Delhi, one
 * choice a chapter and one chapter a night. Only the night opens it (game 23:00 to 04:00).
 */
export function RaatKiDilli({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Result | null>(null);
  if (!v) return <p class="phone-soon">Raat ho rahi hai…</p>;
  const h = v.horror;

  async function choose(choice: string) {
    setBusy(true);
    try {
      const res = await act("/horror/attempt", { choice });
      if (!res.ok) {
        toast(errorText(res.error), "pink", "🌙");
        return;
      }
      const r = res.view.horrorResult as Result;
      setLast(r);
      bridge.emit("life:changed", undefined);
      if (r.outcome === "completed") toast(`Nauvi Chitthi poori! Raat ka Raja stamp mila.`, "green", "👑");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="ec">
      <div class="ec-card">
        <strong>Raat ki Dilli: Nauvi Chitthi</strong>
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
