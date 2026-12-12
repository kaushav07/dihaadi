import { useState } from "preact/hooks";
import type { FundId } from "../../../shared/economy/funds";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import "./Economy.css";

type Tab = "portfolio" | "funds" | "gold";
const TABS: { id: Tab; label: string }[] = [
  { id: "portfolio", label: "Portfolio" },
  { id: "funds", label: "Mutual funds" },
  { id: "gold", label: "Gold" },
];

/** "+12.4%" or "−3.1%". */
export function pct(fraction: number): string {
  const p = Math.round(fraction * 1000) / 10;
  return `${p >= 0 ? "+" : "−"}${Math.abs(p)}%`;
}

/** "₹1,234 (+5.2%)": gain on what was put in. */
export function gainLine(value: number, invested: number): string {
  const gain = value - invested;
  const share = invested > 0 ? gain / invested : 0;
  return `${gain >= 0 ? "+" : "−"}${formatRupees(Math.abs(gain))} (${pct(share)})`;
}

/**
 * Ugao: the investing app. A portfolio of funds and gold, every fund with its NAV, SIP and lump
 * sum, and digital gold or coins (cheaper on Dhanteras and Akshaya Tritiya). Prices move once a
 * game month; the server does every sum.
 */
export function Ugao({ bridge }: { bridge: Bridge }) {
  const [tab, setTab] = useState<Tab>("portfolio");
  const [amount, setAmount] = useState(5_000);
  const [sip, setSip] = useState(2_000);
  const [gold, setGold] = useState(2_000);
  const v = useEconomy();

  async function run(path: string, body: unknown, ok: string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok, "green", "🌱");
  }

  if (!v) return <p class="phone-soon">Planting seeds…</p>;
  const inv = v.invest;
  const held = inv.funds.filter((f) => f.holding && f.holding.units > 0);

  return (
    <div class="ec">
      <div class="ec-card ec-ugao">
        <strong>Your portfolio</strong>
        <span class="ec-big">{formatRupees(inv.value)}</span>
        <small>
          Invested {formatRupees(inv.invested)} · {gainLine(inv.value, inv.invested)}
        </small>
      </div>
      <nav class="ec-tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" class={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "portfolio" && (
        <section class="ec-card">
          <h3>Holdings</h3>
          {held.length === 0 && !inv.gold.holding && (
            <p class="ec-muted">Nothing planted yet. Start a ₹500 SIP: chhota paudha, bada ped.</p>
          )}
          <ul class="ec-list">
            {held.map((f) => (
              <li key={f.id} class="ec-row">
                <span class="ec-grow">
                  <strong>{f.name}</strong>
                  <small>
                    {f.holding?.units.toFixed(2)} units ·{" "}
                    {f.holding?.active ? `SIP ${formatRupees(f.holding.monthly)}` : "no SIP"}
                  </small>
                </span>
                <span class="ec-in">
                  {formatRupees(f.holding?.value ?? 0)}
                  <small>{gainLine(f.holding?.value ?? 0, f.holding?.invested ?? 0)}</small>
                </span>
              </li>
            ))}
            {inv.gold.holding && (
              <li class="ec-row">
                <span class="ec-grow">
                  <strong>Gold (24K)</strong>
                  <small>
                    {inv.gold.holding.digital.toFixed(4)} g digital · {inv.gold.holding.coins} g coins
                  </small>
                </span>
                <span class="ec-in">
                  {formatRupees(inv.gold.holding.value)}
                  <small>{gainLine(inv.gold.holding.value, inv.gold.holding.invested)}</small>
                </span>
              </li>
            )}
          </ul>
          <p class="ec-muted">Prices move once a month, when the month settles. {inv.taxNote}</p>
        </section>
      )}

      {tab === "funds" && (
        <>
          <div class="ec-form">
            <label>
              Lump sum{" "}
              <input
                type="number"
                min={inv.lumpMin}
                step={1000}
                value={amount}
                onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value))}
              />
            </label>
            <label>
              SIP / month{" "}
              <input
                type="number"
                min={500}
                step={500}
                value={sip}
                onInput={(e) => setSip(Number((e.target as HTMLInputElement).value))}
              />
            </label>
          </div>
          {inv.funds.map((f) => (
            <section key={f.id} class="ec-card">
              <h3>{f.name}</h3>
              <p class="ec-muted">
                <span class="ec-tag">{f.kind}</span> <span class="ec-tag">Risk: {f.risk}</span> NAV ₹{f.nav.toFixed(2)}{" "}
                · 1y {pct(f.yearReturn)}
              </p>
              <p>{f.blurb}</p>
              {f.holding && f.holding.units > 0 && (
                <p>
                  Worth <strong>{formatRupees(f.holding.value)}</strong> ·{" "}
                  {gainLine(f.holding.value, f.holding.invested)}
                </p>
              )}
              <div class="ec-form">
                <button
                  type="button"
                  onClick={() =>
                    void run("/funds/lump", { fundId: f.id as FundId, amount }, `${formatRupees(amount)} invested.`)
                  }
                >
                  Invest {formatRupees(amount)}
                </button>
                <button
                  type="button"
                  class="ec-ghost"
                  onClick={() =>
                    void run(
                      "/funds/sip",
                      { fundId: f.id as FundId, monthly: sip },
                      `SIP of ${formatRupees(sip)}/month set.`,
                    )
                  }
                >
                  {f.holding?.active ? "Change SIP" : "Start SIP"}
                </button>
                {f.holding?.active && (
                  <button
                    type="button"
                    class="ec-ghost"
                    onClick={() => void run("/funds/sip", { fundId: f.id as FundId, monthly: 0 }, "SIP paused.")}
                  >
                    Pause SIP
                  </button>
                )}
                {f.holding && f.holding.units > 0 && (
                  <button
                    type="button"
                    class="ec-ghost"
                    onClick={() => void run("/funds/redeem", { fundId: f.id as FundId }, "Redeemed to your bank.")}
                  >
                    Redeem all
                  </button>
                )}
              </div>
            </section>
          ))}
          <p class="ec-muted">{inv.taxNote}</p>
        </>
      )}

      {tab === "gold" && (
        <>
          <section class="ec-card">
            <h3>Sona Sansaar · 24K gold</h3>
            <p>
              Today {formatRupees(inv.gold.price)}/g · buy-back {formatRupees(inv.gold.buyback)}/g
            </p>
            {inv.gold.today ? (
              <p class="ec-result">🪔 {inv.gold.today}! No making charge on coins today. Shagun ka sona.</p>
            ) : (
              <p class="ec-muted">
                Next: {inv.gold.next.name} in {inv.gold.next.inDays} days (no making charge on coins that day).
              </p>
            )}
            {inv.gold.holding && (
              <p>
                You hold {inv.gold.holding.digital.toFixed(4)} g digital and {inv.gold.holding.coins} g in coins, worth{" "}
                <strong>{formatRupees(inv.gold.holding.value)}</strong>.
              </p>
            )}
          </section>
          <section class="ec-card">
            <h3>Digital gold</h3>
            <p class="ec-muted">Any amount from {formatRupees(inv.gold.digitalMin)}. 3% GST on buying.</p>
            <div class="ec-form">
              <input
                type="number"
                min={inv.gold.digitalMin}
                step={500}
                value={gold}
                onInput={(e) => setGold(Number((e.target as HTMLInputElement).value))}
              />
              <button type="button" onClick={() => void run("/gold/digital", { amount: gold }, "Gold bought.")}>
                Buy
              </button>
              {inv.gold.holding && inv.gold.holding.digital > 0 && (
                <button
                  type="button"
                  class="ec-ghost"
                  onClick={() => void run("/gold/sell", { kind: "digital" }, "Digital gold sold.")}
                >
                  Sell all
                </button>
              )}
            </div>
          </section>
          <section class="ec-card">
            <h3>Gold coins</h3>
            <ul class="ec-list">
              {inv.gold.coins.map((c) => (
                <li key={c.grams} class="ec-row">
                  <span class="ec-grow">
                    {c.grams} g coin
                    <small>incl. {inv.gold.today ? "no making charge" : "making charge"} and GST</small>
                  </span>
                  <button
                    type="button"
                    onClick={() => void run("/gold/coin", { grams: c.grams }, `${c.grams} g coin bought.`)}
                  >
                    {formatRupees(c.price)}
                  </button>
                </li>
              ))}
            </ul>
            {inv.gold.holding && inv.gold.holding.coins > 0 && (
              <button
                type="button"
                class="ec-ghost"
                onClick={() => void run("/gold/sell", { kind: "coins" }, "Coins sold back.")}
              >
                Sell coins back
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
