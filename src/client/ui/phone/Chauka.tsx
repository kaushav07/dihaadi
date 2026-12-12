import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import { GullyCricket } from "../quests/games/GullyCricket";
import "../quests/Quests.css";
import "./Economy.css";

/** Score that counts as a good innings (a bigger lift). */
const GULLY_GOOD = 60;

/**
 * Chauka: cricket. Tonight's league match (watch it on the dhaba TV, or go to the ground with a
 * ticket), a gully innings when the kids are out, the fixtures, and seats at the Dilli Gate
 * Stadium for Delhi home games at real prices.
 */
export function Chauka({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [playing, setPlaying] = useState<string | null>(null);
  const [scene, setScene] = useState<string[] | null>(null);
  const [stand, setStand] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!v) return <p class="ec-muted">Score load ho raha hai…</p>;
  const c = v.cricket;

  async function run(path: string, body: unknown, ok: (view: Record<string, unknown>) => string, icon = "🏏") {
    setBusy(true);
    try {
      const r = await act(path, body);
      if (!r.ok) {
        toast(errorText(r.error), "pink", "⚠️");
        return null;
      }
      bridge.emit("life:changed", undefined);
      toast(ok(r.view), "green", icon);
      return r.view;
    } finally {
      setBusy(false);
    }
  }

  if (playing) {
    return (
      <div class="ec">
        <GullyCricket
          seed={playing}
          pass={GULLY_GOOD}
          quit={() => setPlaying(null)}
          finish={(score) => {
            setPlaying(null);
            void run("/cricket/gully", { score }, (view) => {
              const g = view.gully as { lift: number; window: boolean };
              return g.window
                ? `CHHANNN! Khidki gayi. Phir bhi maza aaya: mood +${g.lift}.`
                : `Gully cricket: mood +${g.lift}.`;
            });
          }}
        />
      </div>
    );
  }

  if (scene) {
    return (
      <div class="ec">
        <section class="ec-card">
          <h3>Match day at the Dilli Gate Stadium</h3>
          <ol class="ec-list">
            {scene.map((line) => (
              <li key={line} class="ec-row">
                {line}
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setScene(null)}>
            Ghar chalo
          </button>
        </section>
      </div>
    );
  }

  const live = c.live;
  const liveTicket = live ? c.tickets.find((t) => t.id === live.id && !t.attended) : undefined;
  return (
    <div class="ec">
      <section class="ec-card">
        <h3>{c.league}</h3>
        {live ? (
          <>
            <p>
              LIVE: <strong>{live.home}</strong> vs <strong>{live.away}</strong> at {live.ground}
            </p>
            <div class="ec-row ec-wrap">
              <button
                type="button"
                disabled={busy || live.watched}
                onClick={() =>
                  void run("/cricket/watch", {}, (view) => {
                    const w = view.watched as { lift: number; line: string };
                    return `Dhabe pe poora mohalla! ${w.line}. Mood +${w.lift}.`;
                  })
                }
              >
                {live.watched ? "Dekh liya ✓" : "Dhabe pe dekho"}
              </button>
              {liveTicket && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const view = await run("/cricket/attend", { matchId: live.id }, () => "Stadium pahunch gaye!", "🏟️");
                    const a = view?.attended as { scene: string[] } | undefined;
                    if (a) setScene(a.scene);
                  }}
                >
                  Stadium jao 🎟️
                </button>
              )}
            </div>
          </>
        ) : c.today ? (
          <p>
            Aaj shaam 7:30: {c.today.home} vs {c.today.away}. Dhabe pe TV lagega.
          </p>
        ) : (
          <p class="ec-muted">Aaj koi match nahi. Season late March se May tak.</p>
        )}
      </section>

      <section class="ec-card">
        <h3>Gully cricket</h3>
        <p class="ec-muted">
          Society park ya gali mein: bachche, uncle log fielding mein. Rules: upar gaya toh out, one tip one hand.
        </p>
        <button type="button" disabled={!c.gullyOpen || c.gullyPlayedToday} onClick={() => setPlaying(`${v.now}`)}>
          {c.gullyPlayedToday ? "Aaj khel liya ✓" : c.gullyOpen ? "Khelo! 🏏" : "Bachche shaam 4-7 / weekend pe"}
        </button>
      </section>

      {c.tickets.length > 0 && (
        <section class="ec-card">
          <h3>Mere tickets</h3>
          {c.tickets.map((t) => (
            <div key={t.id} class="ec-row">
              <span class="ec-grow">
                {t.date}: {t.home} vs {t.away}
                <small>{t.stand}</small>
              </span>
              <span>{t.attended ? "Ho aaye ✓" : "7:30 pm"}</span>
            </div>
          ))}
        </section>
      )}

      <section class="ec-card">
        <h3>Fixtures</h3>
        {c.upcoming.map((m) => {
          const owned = c.tickets.some((t) => t.id === m.id);
          const pick = stand[m.id] ?? c.stands[0].id;
          return (
            <article key={m.id} class="ec-option">
              <header>
                <strong>
                  {m.home} vs {m.away}
                </strong>
                <span class="ec-tag">{m.date}</span>
              </header>
              <small>
                {m.stage === "league" ? `Match ${m.no}` : m.stage.replace("-", " ")} · {m.ground}
              </small>
              {m.atDelhi && !owned && (
                <div class="ec-row ec-wrap">
                  <select
                    value={pick}
                    onChange={(e) => setStand({ ...stand, [m.id]: (e.target as HTMLSelectElement).value })}
                  >
                    {c.stands.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {formatRupees(s.price)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        "/cricket/ticket",
                        { matchId: m.id, stand: pick },
                        () => "Ticket book! QR screenshot le lo.",
                        "🎟️",
                      )
                    }
                  >
                    Ticket
                  </button>
                </div>
              )}
              {owned && <small>🎟️ Ticket hai</small>}
            </article>
          );
        })}
      </section>
    </div>
  );
}
