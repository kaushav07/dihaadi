import { useEffect, useState } from "preact/hooks";
import { ncrMap } from "../../../shared/map";
import { type Destination, type RideQuote, rideDestinations, rideQuote } from "../../../shared/ride";
import { daySurcharge } from "../../../shared/seasons/today";
import { type Place, placeKey } from "../../../shared/travel";
import type { Bridge } from "../../bridge";
import { dayHere } from "../../game/world-day";
import { formatRupees } from "../../juice";
import { fetchLocation, quoteRide } from "../../net/api";
import { toast } from "../../toasts";
import { rideNow, spokenPlace } from "../AutoRide";
import "./Ubar.css";
import { IN_CLASS } from "../../net/in-class";

const DRIVERS = [
  { name: "Ravi", car: "Swift Dzire (white, obviously)", plate: "DL 1R AB 4521" },
  { name: "Sukhwinder", car: "WagonR (CNG, boot full)", plate: "HR 26 DK 0907" },
  { name: "Mohit", car: "Etios (AC 'chal raha hai')", plate: "UP 16 CT 3310" },
];

const ERRORS: Record<string, string> = {
  insufficient_funds: "Payment declined. Try walking, it's free.",
  in_transit: "You're already on the road. One ride at a time.",
  in_class: IN_CLASS,
  fare_changed: "Prices changed (surge). Look again.",
  too_far: "That's out of Ubar's range today.",
};

type Picked = { to: Place; quote: RideQuote };

/** Ubar: a cab to anywhere nearby at a fixed price, booked from anywhere, with a night surge. */
export function Ubar({ bridge, areaId, close }: { bridge: Bridge; areaId: string; close: () => void }) {
  const [here, setHere] = useState<{ place: Place; busy: boolean } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchLocation().then((found) => {
      if (found) setHere({ place: found.location.place, busy: found.location.trip !== null });
    });
  }, []);

  if (!here) return <p class="ub-wait">Finding you… (GPS accuracy: 2 km)</p>;
  if (here.busy) return <p class="ub-wait">{ERRORS.in_transit}</p>;

  // Rain (and a waterlogged street here) puts the price up, as the server's quote will; a dev
  // preview's weather (`?season=monsoon&weather=rain`) shows in the estimates too.
  const street = here.place.kind === "home" ? `area:${areaId}` : placeKey(here.place);
  const day = dayHere(street);
  const hour = day.hour;
  const weather = daySurcharge(day);
  const list: Destination[] = rideDestinations(ncrMap, here.place, areaId, "ubar");
  const driver = DRIVERS[Math.floor(Date.now() / 600_000) % DRIVERS.length] ?? DRIVERS[0];

  async function choose(to: Place) {
    setBusy(true);
    setError(null);
    try {
      const result = await quoteRide({ to, mode: "ubar" });
      if (!result.ok) setError(ERRORS[result.error] ?? `Could not quote (${result.error}).`);
      else setPicked({ to, quote: result.quote });
    } finally {
      setBusy(false);
    }
  }

  async function book(p: Picked) {
    setBusy(true);
    setError(null);
    try {
      const failed = await rideNow(bridge, areaId, { to: p.to, mode: "ubar", fare: p.quote.fare });
      if (failed) {
        setError(ERRORS[failed.error] ?? `Could not book (${failed.error}).`);
        if (failed.quote) setPicked({ ...p, quote: failed.quote });
        return;
      }
      toast(`Ubar booked: ${formatRupees(p.quote.fare)} to ${spokenPlace(p.to, areaId)}`, "gold", "🚕");
      close();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="ub">
      <div class="ub-map" aria-hidden="true">
        <span class="ub-you">📍</span>
        <span class="ub-car ub-car-1">🚕</span>
        <span class="ub-car ub-car-2">🚕</span>
        <span class="ub-car ub-car-3">🛺</span>
      </div>
      <p class="ub-from">
        From <strong>{spokenPlace(here.place, areaId)}</strong>
      </p>
      {picked ? (
        <section class="ub-confirm">
          <h3>UbarGo to {spokenPlace(picked.to, areaId)}</h3>
          <p class="ub-fare">
            {formatRupees(picked.quote.fare)}
            {picked.quote.night && <span class="ub-surge">1.4x surge · it's late</span>}
            {picked.quote.weather && <span class="ub-surge">{picked.quote.weather}x rain fare</span>}
          </p>
          <p>
            {picked.quote.km} km · about {picked.quote.minutes} min (incl. driver asking "kahan ho?")
          </p>
          <div class="ub-driver">
            <span aria-hidden="true">🧔</span>
            <span>
              <strong>{driver?.name} · 4.9★</strong>
              <small>
                {driver?.car} · {driver?.plate}
              </small>
            </span>
          </div>
          {error && <p class="ub-error">{error}</p>}
          <div class="ub-actions">
            <button type="button" class="ub-cancel" disabled={busy} onClick={() => setPicked(null)}>
              Back
            </button>
            <button type="button" class="ub-book" disabled={busy} onClick={() => void book(picked)}>
              {busy ? "Booking…" : "Confirm UbarGo"}
            </button>
          </div>
        </section>
      ) : (
        <>
          <h3 class="ub-where">Where to? {weather > 1 && <span class="ub-surge">{weather}x rain fare</span>}</h3>
          {error && <p class="ub-error">{error}</p>}
          <ul class="ub-list">
            {list.map((d, i) => {
              const estimate = rideQuote({ seed: "", km: d.km, hour, mode: "ubar", haggles: 0, weather });
              return (
                <li key={placeKey(d.place)} style={{ animationDelay: `${i * 50}ms` }}>
                  <button type="button" class="ub-row" disabled={busy} onClick={() => void choose(d.place)}>
                    <span class="ub-pin" aria-hidden="true">
                      {d.place.kind === "home"
                        ? "🏠"
                        : d.place.kind === "hub"
                          ? "🏢"
                          : d.place.kind === "area"
                            ? "🏘️"
                            : "🚇"}
                    </span>
                    <span class="ub-row-text">
                      <strong>{spokenPlace(d.place, areaId)}</strong>
                      <small>
                        {d.km} km · {estimate.minutes} min
                      </small>
                    </span>
                    <span class="ub-price">{formatRupees(estimate.fare)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
