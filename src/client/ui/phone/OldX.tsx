import { useEffect, useState } from "preact/hooks";
import { type Listing, MAX_VEHICLES, MODELS, unsoldListings } from "../../../shared/vehicle";
import type { Bridge } from "../../bridge";
import { formatRupees } from "../../juice";
import { buyVehicle, fetchVehicle, garageOf, sellVehicle, transportError, type VehicleView } from "../../net/transport";
import { toast } from "../../toasts";
import "./Ubar.css";

const ICONS = { "two-wheeler": "🛵", car: "🚗" } as const;

/** OldX: second-hand scooters, bikes and cars from owners and dealers. A new set of ads each game week. */
export function OldX({ bridge }: { bridge: Bridge }) {
  const [view, setView] = useState<VehicleView | null>(null);
  const [picked, setPicked] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchVehicle().then((r) => (r.ok ? setView(r) : setError(transportError(r.error))));
  }, []);

  if (!view) return <p class="ub-wait">{error ?? "Loading ads… (and 14 pop-ups)"}</p>;

  async function buy(l: Listing) {
    setBusy(true);
    setError(null);
    try {
      const r = await buyVehicle(l.id);
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      toast(`${MODELS[l.model].name} ab aapki! ${formatRupees(l.price)} gaye. Gaadi app mein dekho.`, "gold", "🔑");
      // The gaadi just bought leaves the listings: it is parked outside now.
      setView((v) => (v ? { ...v, ...garageOf(r), listings: v.listings.filter((x) => x.id !== l.id) } : v));
      setPicked(null);
    } finally {
      setBusy(false);
    }
  }

  async function sell(vehicleId: string, value: number) {
    setBusy(true);
    setError(null);
    try {
      const r = await sellVehicle(vehicleId, value);
      if (!r.ok) {
        setError(transportError(r.error));
        void fetchVehicle().then((f) => f.ok && setView(f));
        return;
      }
      bridge.emit("life:changed", undefined);
      toast(`Gaadi bik gayi! ${formatRupees(r.sold.net)} account mein aaye.`, "gold", "🤝");
      setView((v) => (v ? { ...v, ...garageOf(r) } : v));
    } finally {
      setBusy(false);
    }
  }

  const full = view.vehicles.length >= MAX_VEHICLES;
  if (picked) {
    const spec = MODELS[picked.model];
    return (
      <section class="ub-confirm">
        <h3>
          {spec.name} ({picked.year})
        </h3>
        <p class="ub-fare">{formatRupees(picked.price)}</p>
        <p>
          {picked.km.toLocaleString("en-IN")} km · {spec.fuel === "cng" ? "CNG" : "Petrol"} ·{" "}
          {picked.seller === "dealer" ? "Dealer" : "Owner"}
        </p>
        <p>
          PUC: {picked.pucDays > 0 ? `${picked.pucDays} days left` : "expired"} · Insurance:{" "}
          {picked.insuranceDays > 0 ? `${picked.insuranceDays} days left` : "expired"}
        </p>
        <p>
          RC: {picked.rcTransferred ? "dealer transfers it to you" : "in the seller's name; transfer it at the RTO"}
        </p>
        <p>
          <em>"{picked.note}"</em>
        </p>
        {error && <p class="ub-error">{error}</p>}
        <div class="ub-actions">
          <button type="button" class="ub-cancel" disabled={busy} onClick={() => setPicked(null)}>
            Back
          </button>
          <button type="button" class="ub-book" disabled={busy || full} onClick={() => void buy(picked)}>
            {full ? `Garage full (${MAX_VEHICLES})` : busy ? "Paying…" : "Buy now (no test ride)"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div class="ub">
      {view.vehicles.map((v) => {
        const resale = view.resale[v.id];
        if (!resale) return null;
        return (
          <section class="ub-confirm" key={v.id}>
            <h3>
              Sell your {MODELS[v.model].name} ({v.year})
            </h3>
            <p class="ub-fare">{formatRupees(resale.value)}</p>
            {resale.challansDue > 0 && (
              <p>
                Pending challans {formatRupees(resale.challansDue)} pehle bharenge. Haath mein:{" "}
                {formatRupees(resale.net)}
              </p>
            )}
            <p>
              <em>"Bhai, last kitna?" Buyer ready hai, cash nahi UPI.</em>
            </p>
            <div class="ub-actions">
              <button
                type="button"
                class="ub-book"
                disabled={busy || resale.net < 0 || v.impoundedAt !== null}
                onClick={() => void sell(v.id, resale.value)}
              >
                {busy
                  ? "Selling…"
                  : v.impoundedAt !== null
                    ? "In the pound"
                    : resale.net < 0
                      ? "Challans too high"
                      : "Sell now"}
              </button>
            </div>
          </section>
        );
      })}
      <h3 class="ub-where">Fresh recommendations near you</h3>
      {error && <p class="ub-error">{error}</p>}
      <ul class="ub-list">
        {unsoldListings(view.listings, view.vehicles).map((l, i) => {
          const spec = MODELS[l.model];
          return (
            <li key={l.id} style={{ animationDelay: `${i * 50}ms` }}>
              <button type="button" class="ub-row" onClick={() => setPicked(l)}>
                <span class="ub-pin" aria-hidden="true">
                  {ICONS[spec.kind]}
                </span>
                <span class="ub-row-text">
                  <strong>
                    {spec.name} {l.year}
                  </strong>
                  <small>
                    {l.seller === "dealer" ? "Dealer" : "Owner"} · {Math.round(l.km / 1000)}k km
                  </small>
                </span>
                <span class="ub-price">{formatRupees(l.price)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
