import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { refreshShop } from "../../shop-state";
import { toast } from "../../toasts";
import "./Economy.css";

/** What the cheapest Zwiggy meal costs, for the comparison line. */
const ZWIGGY_FROM = 150;

/**
 * Rasoi: cooking at home. The pantry (portions left from opened packs), the cooking level, and
 * the dishes: what each takes, what a plate costs this month, and a Cook button. Sabzi from the
 * Sabzi Wala's thela, dal-chawal-atta from the kirana; the dish lands in the Jhola when ready.
 */
export function Rasoi({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [busy, setBusy] = useState<string | null>(null);
  if (!v) return <p class="ec-muted">Gas on kar rahe hain…</p>;
  const k = v.kitchen;
  const kitchen = v.home.lease !== null && v.home.lease.kind !== "pg";

  async function cook(id: string, name: string) {
    setBusy(id);
    try {
      const r = await act("/kitchen/cook", { dish: id });
      if (!r.ok) {
        toast(errorText(r.error), "pink", "🍳");
        return;
      }
      const c = r.view.cooked as { label: string; minutes: number } | undefined;
      bridge.emit("life:changed", undefined);
      void refreshShop();
      toast(`${name}: ${c?.label ?? "ban raha hai"}. ${c?.minutes ?? ""} min mein Jhole mein.`, "green", "🍳");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div class="ec">
      <section class="ec-card">
        <h3>Rasoi · level {k.level}</h3>
        <p>
          {k.cooked} dishes cooked · {k.xp} XP{k.nextAt !== null ? ` (next level at ${k.nextAt})` : " (max!)"}
        </p>
        {!kitchen && <p class="ec-warn">Kitchen nahi hai: 1RK ya shared flat mein shift karo (Ghar app).</p>}
        <p class="ec-muted">
          Sabzi: gali ka Sabzi Wala (rate mausam ke hisaab se). Dal, chawal, atta, poha, maggi: kirana. Ghar ka khaana
          Zwiggy ({formatRupees(ZWIGGY_FROM)}+) se bahut sasta.
        </p>
      </section>

      <section class="ec-card">
        <h3>Pantry</h3>
        {k.pantry.length === 0 ? (
          <p class="ec-muted">Khaali. Jhole ke packs cooking ke waqt khud khul jaate hain.</p>
        ) : (
          <ul class="ec-list">
            {k.pantry.map((p) => (
              <li key={p.id} class="ec-row">
                <span class="ec-grow">{p.label}</span>
                <span>{p.portions} portions</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="ec-card">
        <h3>Kya banayein?</h3>
        {k.dishes.map((d) => (
          <article key={d.id} class="ec-option">
            <header>
              <strong>
                {d.emoji} {d.name}
              </strong>
              <span class="ec-tag">~{formatRupees(d.plate)}/plate</span>
            </header>
            <small>
              {d.needs.map((n) => `${n.label}${n.n > 1 ? ` x${n.n}` : ""}`).join(" + ")} · {d.minutes} min · Bhookh +
              {d.bhookh}
            </small>
            <div class="ec-row">
              <span class="ec-grow" />
              <button type="button" disabled={!kitchen || busy !== null} onClick={() => void cook(d.id, d.name)}>
                {busy === d.id ? "Ban raha hai…" : "Banao"}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
