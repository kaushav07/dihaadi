import { useEffect, useState } from "preact/hooks";
import { realToGame } from "../../../shared/clock";
import { FD_TERMS, type FdTerm } from "../../../shared/economy/invest";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { type EconomyView, fetchUpi, type UpiTxn } from "../../net/economy";
import { toast } from "../../toasts";
import { Laptop } from "../Laptop";
import "./Economy.css";

type Tab = "upi" | "savings" | "card" | "worth" | "payslips";
const TABS: { id: Tab; label: string }[] = [
  { id: "upi", label: "History" },
  { id: "savings", label: "FD & SIP" },
  { id: "card", label: "Card" },
  { id: "worth", label: "Net worth" },
  { id: "payslips", label: "Payslips" },
];

/** "12 Mar, 09:41" on the World Clock. */
function when(at: number): string {
  const t = realToGame(at);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${t.day} ${months[t.month - 1]}, ${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

function History() {
  const [txns, setTxns] = useState<UpiTxn[] | null>(null);
  const [more, setMore] = useState(true);
  useEffect(() => {
    void fetchUpi().then((t) => {
      setTxns(t);
      setMore(t.length === 30);
    });
  }, []);
  if (!txns) return <p class="ec-muted">Loading the passbook…</p>;
  if (txns.length === 0) return <p class="ec-muted">No transactions yet. Suspiciously frugal.</p>;
  const older = async () => {
    const next = await fetchUpi(txns.at(-1)?.id ?? null);
    setTxns([...txns, ...next]);
    setMore(next.length === 30);
  };
  return (
    <>
      <ul class="ec-list">
        {txns.map((t) => (
          <li key={t.id} class="ec-txn">
            <span class={`ec-dot ${t.amount > 0 ? "in" : "out"}`}>{t.card ? "💳" : t.amount > 0 ? "↓" : "↑"}</span>
            <span class="ec-grow">
              <strong>{t.note}</strong>
              <small>
                {when(t.at)}
                {t.card ? " · on the card, bank balance untouched" : ""}
              </small>
            </span>
            <span class={t.amount > 0 ? "ec-in" : "ec-out"}>
              {t.amount > 0 ? "+" : "−"}
              {formatRupees(Math.abs(t.amount))}
            </span>
          </li>
        ))}
      </ul>
      {more && (
        <button type="button" class="ec-ghost" onClick={() => void older()}>
          Older
        </button>
      )}
    </>
  );
}

/** PhonePaisa: the UPI passbook, FDs and the SIP, the Udhaar card, net worth and payslips. */
/** The bazaar bachat under net worth: rupees saved haggling, and the best deal. */
export function bachatLine(b: EconomyView["bazaar"] | undefined): string {
  if (!b || b.deals === 0) return "Bazaar bachat: abhi tak zero. Sarojini bula raha hai. 🛍️";
  const best = b.best ? ` Best: ${b.best.item}, ${formatRupees(b.best.saved)} bachaye.` : "";
  return `Bazaar bachat: ${formatRupees(b.bachat)} over ${b.deals} ${b.deals === 1 ? "deal" : "deals"} 🤝.${best}`;
}

export function PhonePaisa({ bridge, upiId }: { bridge: Bridge; upiId: string }) {
  const [tab, setTab] = useState<Tab>("upi");
  const [fd, setFd] = useState({ amount: 10_000, term: 12 as FdTerm });
  const [sip, setSip] = useState(2_000);
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const v = useEconomy();

  async function run(path: string, body: unknown, ok: string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok, "green", "✅");
  }

  return (
    <div class="ec">
      <div class="ec-card ec-paisa">
        <strong>{upiId}@paisa</strong>
        <span class="ec-big">{v ? formatRupees(v.balance) : "…"}</span>
        <small>Bharosa Bank savings · Scratch card won: ₹0</small>
      </div>
      <nav class="ec-tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" class={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "upi" && <History />}

      {tab === "savings" && v && (
        <>
          <section class="ec-card">
            <h3>Fixed deposits</h3>
            {v.savings.fds.length === 0 && <p class="ec-muted">No FDs. Papa would like a word.</p>}
            {v.savings.fds.map((f) => (
              <div key={f.id} class="ec-row">
                <span class="ec-grow">
                  {formatRupees(f.principal)} · {f.term} mo @ {f.rate}%
                  <small>
                    Now {formatRupees(f.value)} · matures {f.maturesIn} at {formatRupees(f.maturity)}
                  </small>
                </span>
                <button
                  type="button"
                  class="ec-ghost"
                  onClick={() => void run(`/fd/${encodeURIComponent(f.id)}/break`, {}, "FD broken. Money's back.")}
                >
                  Break
                </button>
              </div>
            ))}
            <div class="ec-form">
              <input
                type="number"
                min={5000}
                step={1000}
                value={fd.amount}
                onInput={(e) => setFd({ ...fd, amount: Number((e.target as HTMLInputElement).value) })}
              />
              <select
                value={fd.term}
                onChange={(e) => setFd({ ...fd, term: Number((e.target as HTMLSelectElement).value) as FdTerm })}
              >
                {FD_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t} months · {v.savings.rates[t]}%
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => void run("/fd", fd, "FD booked. Papa is proud.")}>
                Book FD
              </button>
            </div>
          </section>
          <section class="ec-card">
            <h3>SIP · Chillar Nifty Index Fund</h3>
            <p class="ec-muted">NAV this month: ₹{v.savings.nav.toFixed(2)} (markets go up and down; mostly up)</p>
            {v.savings.sip && (
              <p>
                {v.savings.sip.active ? `${formatRupees(v.savings.sip.monthly)}/month` : "Paused"} ·{" "}
                {v.savings.sip.units.toFixed(2)} units · invested {formatRupees(v.savings.sip.invested)} · worth{" "}
                <strong>{formatRupees(v.savings.sip.value)}</strong>
              </p>
            )}
            <div class="ec-form">
              <input
                type="number"
                min={500}
                step={500}
                value={sip}
                onInput={(e) => setSip(Number((e.target as HTMLInputElement).value))}
              />
              <button
                type="button"
                onClick={() => void run("/sip", { monthly: sip }, "SIP set. Compounding ka jaadu.")}
              >
                Start / change
              </button>
              {v.savings.sip?.active && (
                <button type="button" class="ec-ghost" onClick={() => void run("/sip", { monthly: 0 }, "SIP paused.")}>
                  Pause
                </button>
              )}
              {v.savings.sip && v.savings.sip.units > 0 && (
                <button type="button" class="ec-ghost" onClick={() => void run("/sip/redeem", {}, "Units redeemed.")}>
                  Redeem
                </button>
              )}
            </div>
          </section>
        </>
      )}

      {tab === "card" && v && (
        <section class="ec-card ec-creditcard">
          {v.card ? (
            <>
              <h3>Bharosa Udhaar Platinum</h3>
              <div class="ec-grid">
                <span>
                  Limit <strong>{formatRupees(v.card.limit)}</strong>
                </span>
                <span>
                  Available <strong>{formatRupees(v.card.available)}</strong>
                </span>
                <span>
                  Last bill <strong>{formatRupees(v.card.billed)}</strong>
                </span>
                <span>
                  Minimum due <strong>{formatRupees(v.card.minDue)}</strong>
                </span>
              </div>
              {(v.card.spends ?? []).length > 0 && (
                <ul class="ec-list">
                  {(v.card.spends ?? [])
                    .slice()
                    .reverse()
                    .map((sp, i) => (
                      <li key={`${sp.label}:${i}`} class="ec-txn">
                        <span class="ec-grow">
                          <strong>{sp.label}</strong>
                          <small>Unbilled · {sp.month}</small>
                        </span>
                        <span class="ec-out">−{formatRupees(sp.amount)}</span>
                      </li>
                    ))}
                </ul>
              )}
              {(v.card.lastSpends ?? []).length > 0 && (
                <p class="ec-muted">
                  Last bill:{" "}
                  {(v.card.lastSpends ?? []).map((sp) => `${sp.label} ${formatRupees(sp.amount)}`).join(" · ")}
                </p>
              )}
              {v.card.emis.map((e) => (
                <p key={e.id} class="ec-muted">
                  EMI: {e.label} · {formatRupees(e.monthly)}/mo · {e.left} left
                </p>
              ))}
              <p class="ec-muted">
                Unpaid bills attract 3.75% a month. Missing the minimum adds a ₹500 late fee. Pay in full, be free.
              </p>
              <div class="ec-form">
                <input
                  type="number"
                  min={1}
                  value={payAmount ?? v.card.payable}
                  onInput={(e) => setPayAmount(Number((e.target as HTMLInputElement).value))}
                />
                <button
                  type="button"
                  disabled={v.card.payable <= 0}
                  onClick={() =>
                    void run("/card/pay", { amount: payAmount ?? v.card?.payable ?? 0 }, "Card payment done.")
                  }
                >
                  Pay
                </button>
                <button
                  type="button"
                  class="ec-ghost"
                  disabled={v.card.minDue <= v.card.paid}
                  onClick={() =>
                    void run(
                      "/card/pay",
                      { amount: Math.max(1, (v.card?.minDue ?? 0) - (v.card?.paid ?? 0)) },
                      "Minimum paid.",
                    )
                  }
                >
                  Pay minimum
                </button>
              </div>
            </>
          ) : v.cardOffer ? (
            <>
              <h3>Pre-approved! (Everyone is.)</h3>
              <p>Udhaar Platinum, limit {formatRupees(v.cardOffer)}. Lifetime free*. *Life is short.</p>
              <button type="button" onClick={() => void run("/card/apply", {}, "Card approved. Use responsibly.")}>
                Apply
              </button>
            </>
          ) : (
            <p class="ec-muted">Bharosa Bank needs a salary slip before it trusts you with udhaar.</p>
          )}
        </section>
      )}

      {tab === "worth" && v && (
        <section class="ec-card">
          <h3>Net worth</h3>
          <ul class="ec-worth">
            <li>
              Bank <span>{formatRupees(v.netWorth.bank)}</span>
            </li>
            <li>
              FDs <span>{formatRupees(v.netWorth.fds)}</span>
            </li>
            <li>
              SIP <span>{formatRupees(v.netWorth.sip)}</span>
            </li>
            {v.netWorth.funds > 0 && (
              <li>
                Other funds (Ugao) <span>{formatRupees(v.netWorth.funds)}</span>
              </li>
            )}
            {v.netWorth.gold > 0 && (
              <li>
                Gold <span>{formatRupees(v.netWorth.gold)}</span>
              </li>
            )}
            <li>
              Rent deposit <span>{formatRupees(v.netWorth.deposit)}</span>
            </li>
            <li class="neg">
              Card owed <span>−{formatRupees(v.netWorth.cardOwed)}</span>
            </li>
            {v.netWorth.rentArrears > 0 && (
              <li class="neg">
                Rent dues <span>−{formatRupees(v.netWorth.rentArrears)}</span>
              </li>
            )}
            <li class="total">
              Total <span>{formatRupees(v.netWorth.total)}</span>
            </li>
          </ul>
          <p class="ec-muted">Sent home so far: {formatRupees(v.family.sentHome)} ❤️</p>
          <p class="ec-muted">{bachatLine(v.bazaar)}</p>
        </section>
      )}

      {tab === "payslips" && <Laptop bridge={bridge} app="payslips" />}
    </div>
  );
}
