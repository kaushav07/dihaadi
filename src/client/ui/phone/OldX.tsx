import { useEffect, useState } from "preact/hooks";
import { type Listing, MODELS } from "../../../shared/vehicle";
import type { Bridge } from "../../bridge";
import { formatRupees } from "../../juice";
import { buyVehicle, fetchVehicle, transportError, type VehicleView } from "../../net/transport";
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
      setView((v) => (v ? { ...v, vehicle: r.vehicle, challans: r.challans } : v));
      setPicked(null);
    } finally {
      setBusy(false);
    }
  }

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
          <em>"{picked.note}"</em>
        </p>
        {error && <p class="ub-error">{error}</p>}
        <div class="ub-actions">
          <button type="button" class="ub-cancel" disabled={busy} onClick={() => setPicked(null)}>
            Back
          </button>
          <button
            type="button"
            class="ub-book"
            disabled={busy || view.vehicle !== null}
            onClick={() => void buy(picked)}
          >
            {view.vehicle ? "You have one already" : busy ? "Paying…" : "Buy now (no test ride)"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div class="ub">
      <h3 class="ub-where">Fresh recommendations near you</h3>
      {error && <p class="ub-error">{error}</p>}
      <ul class="ub-list">
        {view.listings.map((l, i) => {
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
