import { useEffect, useMemo, useState } from "preact/hooks";
import { ncrMap } from "../../shared/map";
import { hasPremium, premiumFare, tableFare } from "../../shared/metro-fares";
import { CARD, cardFare, gameMoment, type Heading, isPeak, stopsAhead, validRecharge } from "../../shared/metro-rules";
import { journeyFare, type MetroState, tokenStationIds } from "../../shared/metro-trip";
import type { Bridge } from "../bridge";
import { currentJourney, lineOf, network, stationName } from "../metro/journey";
import { buyCard, buyToken, fetchMetro, type MetroResult, metroError, rechargeCard } from "../net/metro";
import { toast } from "../toasts";
import "./MetroPanels.css";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const CARD_VALUES = [100, 200, 500];
const RECHARGES = [100, 200, 500, 1000];

type Counter = { stationId: string; machine: "counter" | "tvm" };
type Alight = { stationId: string; lineId: string; heading: Heading };

/** The counter's header line: the card's balance and the token held, either, both or neither. */
export function metroHeader(cardBalance: number | null, hasToken: boolean): string {
  const parts = [
    ...(cardBalance === null ? [] : [`Smart Card: ${rupees(cardBalance)}`]),
    ...(hasToken ? ["Token: aapke paas hai"] : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : "Na card, na token";
}

/** Stations by name, for the token's destination list. */
const STATIONS = [...ncrMap.stations].sort((a, b) => a.name.localeCompare(b.name));

/**
 * The station's paperwork, opened from StationScene: the Customer Care counter or a TVM (buy a
 * token priced by distance, buy or recharge a Smart Card), and the "where do I get off?" list
 * once aboard a train. The server takes the money; this panel only asks.
 */
export function MetroPanels({ bridge }: { bridge: Bridge }) {
  const [counter, setCounter] = useState<Counter | null>(null);
  const [alight, setAlight] = useState<Alight | null>(null);

  useEffect(() => {
    const offs = [
      bridge.on("metro:counter", (c) => {
        setCounter(c);
        bridge.emit("panel:opened", undefined);
      }),
      bridge.on("metro:alight", (a) => {
        setAlight(a);
        bridge.emit("panel:opened", undefined);
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [bridge]);

  return (
    <>
      {counter && (
        <CounterSheet
          bridge={bridge}
          counter={counter}
          onClose={() => {
            setCounter(null);
            bridge.emit("panel:closed", undefined);
          }}
        />
      )}
      {alight && (
        <AlightSheet
          alight={alight}
          onPick={(toStationId, premium) => {
            setAlight(null);
            bridge.emit("panel:closed", undefined);
            bridge.emit("metro:board", toStationId ? { toStationId, premium } : null);
          }}
        />
      )}
    </>
  );
}

function CounterSheet({ bridge, counter, onClose }: { bridge: Bridge; counter: Counter; onClose: () => void }) {
  const here = counter.stationId;
  const [state, setState] = useState<MetroState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const journey = currentJourney();
  const sellable = useMemo(() => tokenStationIds(ncrMap, here), [here]);
  const [dest, setDest] = useState(() => {
    const j = journey?.finalStationId;
    return j && sellable.has(j) ? j : (STATIONS.find((s) => sellable.has(s.id))?.id ?? "");
  });
  const [value, setValue] = useState(CARD_VALUES[0] as number);

  useEffect(() => {
    void fetchMetro().then(setState);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fare = useMemo(() => journeyFare(network, here, dest), [here, dest]);
  const minute = gameMoment(Date.now()).minuteOfDay;

  async function act<T>(call: () => Promise<MetroResult<T>>, ok: (r: MetroResult<T> & { ok: true }) => string) {
    setBusy(true);
    setError(null);
    try {
      const r = await call();
      if (!r.ok) {
        setError(metroError(r.error));
        return;
      }
      setState(r.state);
      bridge.emit("metro:changed", r.state);
      bridge.emit("life:changed", undefined);
      toast(ok(r), "green", "🎫");
    } finally {
      setBusy(false);
    }
  }

  const title = counter.machine === "counter" ? "Customer Care" : "Ticket Vending Machine";
  const card = state?.card ?? null;
  return (
    <div class="travel-panel metro-sheet" role="dialog" aria-label={title}>
      <button type="button" class="travel-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <h2>{title}</h2>
      <p class="travel-note">
        {stationName(here)} · {metroHeader(card?.balance ?? null, Boolean(state?.token))}
      </p>

      {!state?.inside && (
        <section class="metro-block">
          <h3>Token (ek safar)</h3>
          <label class="metro-row">
            Kahan tak?
            <select value={dest} onChange={(e) => setDest((e.target as HTMLSelectElement).value)}>
              {STATIONS.filter((s) => sellable.has(s.id)).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            class="travel-go"
            disabled={busy || fare === null || Boolean(state?.token)}
            onClick={() =>
              act(
                () => buyToken(dest),
                (r) => `Token mila: ${rupees(r.price)}`,
              )
            }
          >
            {state?.token ? "Token pehle se hai" : `Token lo · ${fare === null ? "—" : rupees(fare)}`}
          </button>
        </section>
      )}

      <section class="metro-block">
        <h3>Smart Card</h3>
        {card ? (
          <div class="metro-chips">
            {RECHARGES.map((amount) => (
              <button
                type="button"
                key={amount}
                disabled={busy || !validRecharge(amount, card.balance)}
                onClick={() =>
                  act(
                    () => rechargeCard(amount),
                    () => `Recharge ho gaya: +${rupees(amount)}`,
                  )
                }
              >
                +{rupees(amount)}
              </button>
            ))}
          </div>
        ) : counter.machine === "tvm" ? (
          <p class="travel-lines">Naya card sirf Customer Care counter pe milta hai. TVM pe recharge hota hai.</p>
        ) : (
          <>
            <div class="metro-chips">
              {CARD_VALUES.map((v) => (
                <button type="button" key={v} aria-pressed={v === value} onClick={() => setValue(v)}>
                  {rupees(v)}
                </button>
              ))}
            </div>
            <button
              type="button"
              class="travel-go"
              disabled={busy}
              onClick={() =>
                act(
                  () => buyCard(value),
                  (r) => `Card mila! ${rupees(r.price)} diye`,
                )
              }
            >
              Card lo · {rupees(CARD.deposit + value)} ({rupees(CARD.deposit)} deposit)
            </button>
          </>
        )}
        <p class="travel-lines">
          Card pe 10% off har safar; off-peak (8 se pehle, 12–5, 9 ke baad) 20%.
          {fare !== null && !state?.inside && ` Is safar pe card se ${rupees(cardFare(fare, minute))}`}
          {isPeak(minute) ? " · Abhi peak hai." : " · Abhi off-peak hai."} Gate pe kam se kam{" "}
          {rupees(CARD.minEntryBalance)} chahiye.
        </p>
      </section>
      {error && <p class="travel-error">{error}</p>}
    </div>
  );
}

function AlightSheet({
  alight,
  onPick,
}: {
  alight: Alight;
  onPick: (toStationId: string | null, premium: boolean) => void;
}) {
  const line = lineOf(alight.lineId);
  const stops = line ? stopsAhead(line, alight.stationId, alight.heading) : [];
  const target = currentJourney()?.finalStationId;
  const [premium, setPremium] = useState(false);
  const extra = (to: string) =>
    (premiumFare(alight.lineId, alight.stationId, to) ?? 0) - (tableFare(alight.lineId, alight.stationId, to) ?? 0);
  return (
    <div class="travel-panel metro-sheet" role="dialog" aria-label="Kahan utarna hai?">
      <h2>Kahan utarna hai?</h2>
      <p class="travel-note">
        {line?.name ?? ""} · towards {stationName(stops.at(-1) ?? alight.stationId)}
      </p>
      {hasPremium(alight.lineId) && (
        <label class="travel-note metro-premium">
          <input type="checkbox" checked={premium} onChange={(e) => setPremium(e.currentTarget.checked)} /> Premium
          coach (recliner seats, vending machine). Fare ka aadha aur, bank se, abhi.
        </label>
      )}
      <div class="metro-stops">
        {stops.map((id, i) => (
          <button type="button" key={id} data-goal={id === target} onClick={() => onPick(id, premium)}>
            <span>{i + 1}</span>
            {stationName(id)}
            {premium && <small> +₹{extra(id)}</small>}
          </button>
        ))}
      </div>
      <button type="button" class="travel-go travel-go-gold" onClick={() => onPick(null, false)}>
        Utar jao (platform pe raho)
      </button>
    </div>
  );
}
