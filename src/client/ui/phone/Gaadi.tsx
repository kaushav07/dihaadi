import { useEffect, useState } from "preact/hooks";
import { ncrMap } from "../../../shared/map";
import { rideDestinations } from "../../../shared/ride";
import { type Place, placeKey } from "../../../shared/travel";
import {
  CHALLANS,
  driveKm,
  driveMinutes,
  fuelNeeded,
  HELMET_PRICE,
  MILLI,
  MODELS,
  type Parking,
  parkingFee,
  tankMilli,
} from "../../../shared/vehicle";
import { arriveBy, type Bridge } from "../../bridge";
import { formatRupees } from "../../juice";
import { fetchLocation } from "../../net/api";
import {
  buyHelmet,
  driveTo,
  fetchVehicle,
  payChallan,
  type Result,
  renewPapers,
  transportError,
  type VehicleView,
} from "../../net/transport";
import { toast } from "../../toasts";
import { spokenPlace } from "../AutoRide";
import "./Ubar.css";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Real days until `until`, for "PUC: 3 days left" (a game month is one real day). */
function left(until: number, now: number): string {
  if (until <= now) return "expired";
  const gameDays = Math.floor(((until - now) / DAY_MS) * 30);
  return `${gameDays} days left`;
}

/**
 * Gaadi: the Player's own vehicle. Fuel, PUC and insurance (renew here), a helmet, the eChallan
 * list (pay here), and driving somewhere: pick a place and where to park (a paid lot, or the
 * street and the towing crane's mercy).
 */
export function Gaadi({ bridge, areaId, close }: { bridge: Bridge; areaId: string; close: () => void }) {
  const [view, setView] = useState<VehicleView | null>(null);
  const [here, setHere] = useState<{ place: Place; busy: boolean } | null>(null);
  const [parking, setParking] = useState<Parking>("lot");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchVehicle().then((r) => (r.ok ? setView(r) : setError(transportError(r.error))));
    void fetchLocation().then((found) => {
      if (found) setHere({ place: found.location.place, busy: found.location.trip !== null });
    });
  }, []);

  if (!view) return <p class="ub-wait">{error ?? "Starting… (kick, kick, kick)"}</p>;
  const v = view.vehicle;
  if (!v) return <p class="ub-wait">No vehicle yet. OldX pe dekho: Activa, Splendor, Alto, WagonR.</p>;
  const spec = MODELS[v.model];
  const unit = spec.fuel === "cng" ? "kg" : "L";

  async function act<T>(call: () => Promise<Result<T & Pick<VehicleView, "vehicle" | "challans">>>, ok: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await call();
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      setView((old) => (old ? { ...old, vehicle: r.vehicle, challans: r.challans } : old));
      toast(ok, "green", "📄");
    } finally {
      setBusy(false);
    }
  }

  async function drive(to: Place) {
    if (!v) return;
    setBusy(true);
    setError(null);
    try {
      const r = await driveTo(to, parking);
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      for (const c of r.challans)
        toast(`Challan! ${CHALLANS[c.offence].label}: ${formatRupees(c.amount)}`, "pink", "🚨");
      bridge.emit("ride:started", {
        to: r.place,
        mode: "drive",
        areaId,
        vehicle: MODELS[v.model].kind,
        arriveBy: arriveBy(r),
      });
      close();
    } finally {
      setBusy(false);
    }
  }

  const unpaid = view.challans.filter((c) => c.paidAt === null);
  const places = here && !here.busy ? rideDestinations(ncrMap, here.place, areaId, "ubar") : [];
  return (
    <div class="ub">
      <section class="ub-confirm">
        <h3>
          {spec.name} ({v.year})
        </h3>
        <p>
          Fuel {(v.fuel / MILLI).toFixed(1)}/{(tankMilli(v.model) / MILLI).toFixed(1)} {unit} · fill up at a petrol pump
        </p>
        <div class="ub-actions">
          <button
            type="button"
            class="ub-cancel"
            disabled={busy}
            onClick={() => void act(() => renewPapers("puc"), "PUC renewed.")}
          >
            PUC: {left(v.pucUntil, view.now)} · renew {formatRupees(spec.puc)}
          </button>
          <button
            type="button"
            class="ub-cancel"
            disabled={busy}
            onClick={() => void act(() => renewPapers("insurance"), "Third-party insurance renewed for a year.")}
          >
            Insurance: {left(v.insuredUntil, view.now)} · {formatRupees(spec.insurance)}
          </button>
          {spec.kind === "two-wheeler" && !v.helmet && (
            <button
              type="button"
              class="ub-cancel"
              disabled={busy}
              onClick={() => void act(() => buyHelmet(), "ISI helmet bought. Ab pehno bhi.")}
            >
              Buy helmet {formatRupees(HELMET_PRICE)}
            </button>
          )}
        </div>
      </section>
      {unpaid.length > 0 && (
        <>
          <h3 class="ub-where">eChallan ({unpaid.length} unpaid)</h3>
          <ul class="ub-list">
            {unpaid.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  class="ub-row"
                  disabled={busy}
                  onClick={() => void act(() => payChallan(c.id), `Challan paid: ${formatRupees(c.amount)}`)}
                >
                  <span class="ub-pin" aria-hidden="true">
                    🚨
                  </span>
                  <span class="ub-row-text">
                    <strong>{CHALLANS[c.offence].label}</strong>
                    <small>{CHALLANS[c.offence].law} · tap to pay</small>
                  </span>
                  <span class="ub-price">{formatRupees(c.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p class="ub-error">{error}</p>}
      <h3 class="ub-where">Drive to</h3>
      <div class="ub-actions">
        {(["lot", "street"] as const).map((p) => (
          <button
            type="button"
            key={p}
            class={parking === p ? "ub-book" : "ub-cancel"}
            aria-pressed={parking === p}
            onClick={() => setParking(p)}
          >
            {p === "lot" ? `Paid parking ${formatRupees(parkingFee(v.model, "lot"))}` : "Street (no-parking risk)"}
          </button>
        ))}
      </div>
      {here?.busy && <p class="ub-wait">{transportError("in_transit")}</p>}
      <ul class="ub-list">
        {places.map((d) => {
          const km = driveKm(ncrMap, here?.place ?? d.place, d.place, areaId) ?? d.km;
          const enough = v.fuel >= fuelNeeded(v.model, km);
          return (
            <li key={placeKey(d.place)}>
              <button type="button" class="ub-row" disabled={busy || !enough} onClick={() => void drive(d.place)}>
                <span class="ub-pin" aria-hidden="true">
                  {spec.kind === "car" ? "🚗" : "🛵"}
                </span>
                <span class="ub-row-text">
                  <strong>{spokenPlace(d.place, areaId)}</strong>
                  <small>
                    {km} km · {driveMinutes(v.model, km)} min ·{" "}
                    {enough ? `${(fuelNeeded(v.model, km) / MILLI).toFixed(2)} ${unit}` : "not enough fuel"}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
