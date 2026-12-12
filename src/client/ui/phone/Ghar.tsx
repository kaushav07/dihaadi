import { useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import "./Economy.css";
import { Flatmates } from "./Flatmates";

const KIND_LABEL = { pg: "PG", "1rk": "1RK", "2bhk-share": "Shared 2BHK", "3bhk-share": "Shared 3BHK" } as const;
const STATUS_LINE = {
  ok: null,
  warning: "Landlord warning: rent is late.",
  "final-notice": "FINAL NOTICE: pay the dues or the room goes next month.",
  evicted: "Evicted.",
} as const;

/**
 * Ghar: rent, home, the flatmates, the bills and the family. Move between PGs, 1RKs and shared flats (broker, deposit,
 * 11-month agreements), pay dues, see this month's bijli and paani, the power and the inverter,
 * buy an inverter, an RO or a phone, and book a tanker while water is short (April to July).
 */
export function Ghar({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [pay, setPay] = useState<Record<string, "upi" | "card" | "emi">>({});
  if (!v) return <p class="ec-muted">Loading your landlord's mood…</p>;
  const lease = v.home.lease;

  async function run(path: string, body: unknown, ok: string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok, "green", "🏠");
  }

  return (
    <div class="ec">
      <section class="ec-card ec-home">
        {lease ? (
          <>
            <h3>{v.home.options.find((o) => o.id === lease.optionId)?.name ?? "Your home"}</h3>
            <p>
              Rent {formatRupees(lease.rent)}/month · deposit {formatRupees(lease.deposit)} · since {lease.startMonth}
            </p>
            {STATUS_LINE[v.home.status] && <p class="ec-warn">{STATUS_LINE[v.home.status]}</p>}
            {lease.arrears > 0 && (
              <button type="button" onClick={() => void run("/home/pay-rent", {}, "Dues cleared.")}>
                Pay dues {formatRupees(lease.arrears)}
              </button>
            )}
          </>
        ) : (
          <>
            <h3>Basic single room</h3>
            <p class="ec-muted">Rent comes out on pay day. Bills included, comfort not.</p>
          </>
        )}
        <p class="ec-mood">
          Mood: <strong>{v.mood.label}</strong> ({v.mood.value})
        </p>
      </section>

      {v.flat && <Flatmates bridge={bridge} flat={v.flat} />}

      <section class="ec-card">
        <h3>Bijli & paani</h3>
        <p>
          {v.power.cut
            ? v.power.lightsOn
              ? `Light gayi! Inverter on: ${v.power.inverter}% battery.`
              : "Light gayi! No inverter. Fan stopped, phone on 14%."
            : "Light hai. Fan is spinning at full speed (speed 2 of 5)."}
          {v.power.inverter !== null && !v.power.cut && ` Inverter ${v.power.inverter}%.`}
        </p>
        {v.home.bills?.electricity && (
          <p class="ec-muted">
            This month: ~{v.home.bills.electricity.units} units,{" "}
            {v.home.bills.electricity.freeScheme
              ? "₹0 (Delhi's 200 free units)"
              : formatRupees(v.home.bills.electricity.share)}
            {v.home.bills.water > 0 ? ` · water cans ${formatRupees(v.home.bills.water)}` : " · RO water"}
          </p>
        )}
        {lease?.kind === "pg" && <p class="ec-muted">PG: bills and RO water included. Khaana bhi.</p>}
        {v.home.tanker !== null && (
          <div class="ec-row">
            <span class="ec-grow">Paani ki killat: taps run dry till the monsoon. Book a tanker?</span>
            <button type="button" onClick={() => void run("/home/tanker", {}, "Tanker booked. 6 am, be ready.")}>
              Tanker {formatRupees(v.home.tanker)}
            </button>
          </div>
        )}
      </section>

      <section class="ec-card">
        <h3>Bijli-Ghar store</h3>
        {v.purchases.map((p) => {
          const owned =
            p.id === "inverter"
              ? v.appliances.inverter
              : p.id === "ro"
                ? v.appliances.ro
                : v.appliances.gadgets.includes(p.id);
          const how = pay[p.id] ?? "upi";
          return (
            <div key={p.id} class="ec-row">
              <span class="ec-grow">
                {p.label}
                <small>{formatRupees(p.price)}</small>
              </span>
              {owned ? (
                <span class="ec-muted">Owned ✓</span>
              ) : (
                <>
                  <select
                    value={how}
                    onChange={(e) => setPay({ ...pay, [p.id]: (e.target as HTMLSelectElement).value as "upi" })}
                  >
                    <option value="upi">UPI</option>
                    <option value="card" disabled={!v.card}>
                      Card
                    </option>
                    <option value="emi" disabled={!v.card}>
                      EMI {p.emiMonths.at(-1)} mo
                    </option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      void run("/buy", { itemId: p.id, pay: how, months: p.emiMonths.at(-1) }, `${p.label}: bought!`)
                    }
                  >
                    Buy
                  </button>
                </>
              )}
            </div>
          );
        })}
      </section>

      <section class="ec-card">
        <h3>Find a new home</h3>
        <p class="ec-muted">
          Flats: broker = 1 month, deposit = 2 months. PGs: 1 month deposit. Rent +10% every 11 months.
        </p>
        {v.home.options
          .filter((o) => o.id !== lease?.optionId)
          .map((o) => (
            <article key={o.id} class="ec-option">
              <header>
                <strong>{o.name}</strong>
                <span class="ec-tag">{KIND_LABEL[o.kind]}</span>
              </header>
              <small>{o.blurb}</small>
              <div class="ec-row">
                <span class="ec-grow">
                  {formatRupees(o.rent)}/mo{o.foodIncluded ? " with food" : ""} · move-in {formatRupees(o.cost.total)}
                </span>
                <button
                  type="button"
                  onClick={() => void run("/home/move", { optionId: o.id }, `Moved! You wake up in ${o.name} now.`)}
                >
                  Move
                </button>
              </div>
            </article>
          ))}
        {v.home.moveOut && (
          <p class="ec-muted">
            Moving out returns {formatRupees(v.home.moveOut.refund)} of your {formatRupees(v.home.moveOut.deposit)}{" "}
            deposit (painting {formatRupees(v.home.moveOut.painting)}, cleaning {formatRupees(v.home.moveOut.cleaning)}
            ).
          </p>
        )}
      </section>

      <section class="ec-card">
        <h3>Ghar wale ❤️</h3>
        {v.family.missedStreak > 0 && (
          <p class="ec-muted">{v.family.missedStreak} missed call(s) from home. They're not upset, just missing you.</p>
        )}
        <div class="ec-form">
          <button type="button" onClick={() => void run("/family/call-back", {}, "Called home. Mummy is beaming.")}>
            📞 Call home
          </button>
          {v.family.amounts.map((a) => (
            <button
              key={a}
              type="button"
              class="ec-ghost"
              onClick={() =>
                void run("/family/send", { amount: a }, `Sent ${formatRupees(a)} home. Papa: "Zaroorat nahi thi…"`)
              }
            >
              Send {formatRupees(a)}
            </button>
          ))}
        </div>
        <p class="ec-muted">Optional, always. Sent so far: {formatRupees(v.family.sentHome)}.</p>
      </section>

      <section class="ec-card">
        <h3>Notices</h3>
        {v.inbox.length === 0 && <p class="ec-muted">Nothing yet.</p>}
        <ul class="ec-list">
          {v.inbox.slice(0, 8).map((n) => (
            <li key={n.id} class="ec-notice">
              <small>{n.month}</small> {n.text}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
