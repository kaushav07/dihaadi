import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import "./Economy.css";

type Tab = "tuition" | "reels" | "stall";
const TABS: { id: Tab; label: string }[] = [
  { id: "tuition", label: "Tuition" },
  { id: "reels", label: "Reels" },
  { id: "stall", label: "Weekend stall" },
];

/** "1.2k" style follower counts. */
export function followers(n: number): string {
  if (n >= 1_00_000) return `${Math.round(n / 1_000) / 100}L`.replace(/\.0+L$/, "L");
  if (n >= 1_000) return `${Math.round(n / 100) / 10}k`;
  return String(n);
}

/** Hearts for a parent's satisfaction (0 to 5). */
export function hearts(n: number): string {
  return "♥".repeat(n) + "♡".repeat(Math.max(0, 5 - n));
}

/**
 * Jugaad: side hustles. Tuition for the colony's kids on weekday evenings at home, reels at India
 * Gate, Hauz Khas or CP, and a weekend stall at a crafts bazaar. The server checks the place,
 * the hour and the Energy, and every rupee lands in PhonePaisa as its own UPI line.
 */
export function Jugaad({ bridge }: { bridge: Bridge }) {
  const [tab, setTab] = useState<Tab>("tuition");
  const [qty, setQty] = useState(20);
  const v = useEconomy();

  async function run(path: string, body: unknown, ok: (r: Record<string, unknown>) => string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok(r.view), "green", "💪");
  }

  if (!v) return <p class="phone-soon">Thinking of a jugaad…</p>;
  const { tuition, reels, stall } = v.hustles;
  const stocked = stall.items.filter((i) => (stall.stock[i.id] ?? 0) > 0);

  return (
    <div class="ec">
      <div class="ec-card ec-jugaad">
        <strong>Side hustles</strong>
        <small>
          Tuition {formatRupees(tuition.monthly)}/month · {followers(reels.followers)} followers · stall sales{" "}
          {formatRupees(stall.earned)}
        </small>
      </div>
      <nav class="ec-tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" class={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "tuition" && (
        <section class="ec-card">
          <h3>Evening tuition at home</h3>
          <p class="ec-muted">
            Weekdays {tuition.hours[0] - 12}–{tuition.hours[1] - 12} pm, at home. {tuition.expected} classes a month for
            the full fee; each class costs {tuition.energy} Energy. Happy parents tell the neighbours.
          </p>
          {tuition.students.length === 0 && <p>No students yet. The colony WhatsApp group is waiting.</p>}
          <ul class="ec-list">
            {tuition.students.map((s) => (
              <li key={s.id} class="ec-row">
                <span class="ec-grow">
                  <strong>{s.name}</strong>
                  <small>
                    {s.subject} · {formatRupees(s.fee)}/month · {hearts(s.satisfaction)}
                  </small>
                </span>
                <button
                  type="button"
                  class="ec-ghost"
                  onClick={() => void run("/hustle/tuition/drop", { studentId: s.id }, () => "Batch made smaller.")}
                >
                  Let go
                </button>
              </li>
            ))}
          </ul>
          <p>
            This month: {tuition.sessions}/{tuition.expected} classes
          </p>
          <div class="ec-form">
            <button
              type="button"
              disabled={!tuition.canTeach}
              onClick={() => void run("/hustle/tuition/teach", {}, () => "Class done. Chai and Parle-G for all.")}
            >
              Teach today's class
            </button>
            {tuition.students.length < tuition.max && (
              <button
                type="button"
                class="ec-ghost"
                onClick={() => void run("/hustle/tuition/take", {}, () => "New student! The batch grows.")}
              >
                Ask around the colony
              </button>
            )}
          </div>
        </section>
      )}

      {tab === "reels" && (
        <section class="ec-card">
          <h3>Instaglam reels</h3>
          <p>
            <strong>{followers(reels.followers)}</strong> followers · {reels.posts} reels
          </p>
          {reels.nextDeal && (
            <p class="ec-muted">
              At {followers(reels.nextDeal.followers)}: a deal with {reels.nextDeal.brand} for{" "}
              {formatRupees(reels.nextDeal.pay)}.
            </p>
          )}
          <p class="ec-muted">
            Shoot at {reels.spots.map((s) => s.name).join(", ")}. One reel a day, {reels.energy} Energy. A new spot does
            better than the same one twice.
          </p>
          <p>{reels.here ? `You're at ${reels.here}. Light is good.` : "Not at a reel spot right now."}</p>
          <button
            type="button"
            disabled={!reels.canShoot}
            onClick={() =>
              void run("/hustle/reel", {}, (view) => {
                const r = view.reel as { gained: number; viral: boolean; caption: string } | undefined;
                return r ? `${r.viral ? "VIRAL! " : ""}+${r.gained} followers. "${r.caption}"` : "Reel posted.";
              })
            }
          >
            Shoot a reel
          </button>
        </section>
      )}

      {tab === "stall" && (
        <>
          <section class="ec-card">
            <h3>Weekend stall</h3>
            <p class="ec-muted">
              Saturdays and Sundays, 11 am to 8 pm.{" "}
              {stall.markets.map((m) => `${m.name} (fee ${formatRupees(m.fee)})`).join(" · ")}. A day at the stall costs{" "}
              {stall.energy} Energy. Diyas fly before Diwali, stoles in winter.
            </p>
            <p>
              Stock:{" "}
              {stocked.length === 0 ? "nothing yet" : stocked.map((i) => `${stall.stock[i.id]} ${i.name}`).join(", ")}
            </p>
            <p>{stall.here ? `You're at ${stall.here}.` : "Not at a bazaar right now."}</p>
            <button
              type="button"
              disabled={!stall.canRun}
              onClick={() =>
                void run("/hustle/stall/run", {}, (view) => {
                  const s = view.stall as { revenue: number } | undefined;
                  return `Stall closed: ${formatRupees(s?.revenue ?? 0)} in sales.`;
                })
              }
            >
              Set up the stall
            </button>
          </section>
          <section class="ec-card">
            <h3>Sadar Bazaar wholesale</h3>
            <div class="ec-form">
              Quantity{" "}
              <input
                type="number"
                min={1}
                max={100}
                value={qty}
                onInput={(e) => setQty(Number((e.target as HTMLInputElement).value))}
              />
            </div>
            <ul class="ec-list">
              {stall.items.map((i) => (
                <li key={i.id} class="ec-row">
                  <span class="ec-grow">
                    <strong>{i.name}</strong>
                    <small>
                      Buy {formatRupees(i.cost)} · sell {formatRupees(i.price)}
                    </small>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void run("/hustle/stall/stock", { itemId: i.id, qty }, () => `${qty} × ${i.name} ordered.`)
                    }
                  >
                    Buy {formatRupees(i.cost * qty)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
