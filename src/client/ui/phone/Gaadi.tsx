import { useEffect, useState } from "preact/hooks";
import { gameMinutesBetween } from "../../../shared/clock";
import { ncrMap } from "../../../shared/map";
import { type Place, placeKey } from "../../../shared/travel";
import {
  CHALLANS,
  driveDestinations,
  driveMinutes,
  fuelNeeded,
  HELMET_PRICE,
  type LicenceQuestion,
  licenceFee,
  MILLI,
  MODELS,
  type Parking,
  parkingFee,
  rcTransferFee,
  tankMilli,
  type VehicleKind,
} from "../../../shared/vehicle";
import { arriveBy, type Bridge } from "../../bridge";
import { formatRupees } from "../../juice";
import { fetchLocation } from "../../net/api";
import {
  buyHelmet,
  type Changed,
  driveTo,
  fetchVehicle,
  garageOf,
  licenceTest,
  payChallan,
  type Result,
  releaseVehicle,
  renewPapers,
  takeLicenceTest,
  transferRc,
  transportError,
  type VehicleView,
} from "../../net/transport";
import { toast } from "../../toasts";
import { spokenPlace } from "../AutoRide";
import "./Ubar.css";

/** Game days until `until` on the World Clock, for "PUC: 3 days left" (months run at their own speed). */
export function left(until: number, now: number): string {
  if (until <= now) return "expired";
  const gameDays = Math.floor(gameMinutesBetween(now, until) / (24 * 60));
  return `${gameDays} days left`;
}

const KIND_LABEL: Record<VehicleKind, string> = { "two-wheeler": "Two-wheeler (MCWG)", car: "Car (LMV)" };

type Test = { kind: VehicleKind; fee: number; questions: Omit<LicenceQuestion, "answer">[] };

/**
 * Gaadi: the Player's own vehicles. Pick which to ride; fuel, PUC and insurance (renew here), a
 * helmet, the RC transfer, getting it back from the pound, the licence test, the eChallan list
 * (pay here), and driving somewhere: pick a place and where to park (a paid lot, dearer at malls,
 * markets and CP, or the street and the towing crane's mercy).
 */
export function Gaadi({ bridge, areaId, close }: { bridge: Bridge; areaId: string; close: () => void }) {
  const [view, setView] = useState<VehicleView | null>(null);
  const [here, setHere] = useState<{ place: Place; busy: boolean } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [parking, setParking] = useState<Parking>("lot");
  const [test, setTest] = useState<Test | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchVehicle().then((r) => (r.ok ? setView(r) : setError(transportError(r.error))));
    void fetchLocation().then((found) => {
      if (found) setHere({ place: found.location.place, busy: found.location.trip !== null });
    });
  }, []);

  if (!view) return <p class="ub-wait">{error ?? "Starting… (kick, kick, kick)"}</p>;

  async function act(call: () => Promise<Result<Changed>>, ok: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await call();
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      setView((old) => (old ? { ...old, ...garageOf(r) } : old));
      toast(ok, "green", "📄");
    } finally {
      setBusy(false);
    }
  }

  async function openTest(kind: VehicleKind) {
    setError(null);
    const r = await licenceTest(kind);
    if (!r.ok) setError(transportError(r.error));
    else {
      setTest({ kind: r.kind, fee: r.fee, questions: r.questions });
      setAnswers({});
    }
  }

  async function sitTest(t: Test) {
    setBusy(true);
    setError(null);
    try {
      const r = await takeLicenceTest(t.kind, answers);
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      setView((old) => (old ? { ...old, ...garageOf(r) } : old));
      setTest(null);
      if (r.passed) toast(`Pass! ${r.right}/${r.of}. Licence ghar aa jayega (smart card).`, "gold", "🪪");
      else toast(`Fail: ${r.right}/${r.of}. Fees gayi. Kal phir aana.`, "pink", "📝");
    } finally {
      setBusy(false);
    }
  }

  if (test) {
    return (
      <section class="ub-confirm">
        <h3>Licence test: {KIND_LABEL[test.kind]}</h3>
        <p>Fees {formatRupees(test.fee)} (learner's, test, DL, smart card). Teen sawaal, do sahi chahiye.</p>
        {test.questions.map((q) => (
          <fieldset key={q.id} class="ub-actions">
            <legend>{q.text}</legend>
            {q.options.map((o, i) => (
              <button
                type="button"
                key={o}
                class={answers[q.id] === i ? "ub-book" : "ub-cancel"}
                aria-pressed={answers[q.id] === i}
                onClick={() => setAnswers({ ...answers, [q.id]: i })}
              >
                {o}
              </button>
            ))}
          </fieldset>
        ))}
        {error && <p class="ub-error">{error}</p>}
        <div class="ub-actions">
          <button type="button" class="ub-cancel" disabled={busy} onClick={() => setTest(null)}>
            Back
          </button>
          <button type="button" class="ub-book" disabled={busy} onClick={() => void sitTest(test)}>
            {busy ? "Checking…" : `Submit · ${formatRupees(test.fee)}`}
          </button>
        </div>
      </section>
    );
  }

  const missing = (["two-wheeler", "car"] as const).filter((k) => !view.licences.includes(k));
  const licenceSection = (
    <section class="ub-confirm">
      <h3>Driving licence</h3>
      <p>
        {view.licences.length > 0
          ? view.licences.map((k) => KIND_LABEL[k]).join(", ")
          : "None yet. Checkpoint pe ₹5,000."}
      </p>
      <div class="ub-actions">
        {missing.map((k) => (
          <button type="button" key={k} class="ub-cancel" disabled={busy} onClick={() => void openTest(k)}>
            Test: {KIND_LABEL[k]} · {formatRupees(licenceFee(k))}
          </button>
        ))}
      </div>
    </section>
  );

  const v = view.vehicles.find((x) => x.id === picked) ?? view.vehicles[0];
  if (!v)
    return (
      <div class="ub">
        <p class="ub-wait">No vehicle yet. OldX pe dekho: Activa, Splendor, Alto, WagonR.</p>
        {licenceSection}
        {error && <p class="ub-error">{error}</p>}
      </div>
    );
  const spec = MODELS[v.model];
  const unit = spec.fuel === "cng" ? "kg" : "L";
  const towed = v.impoundedAt !== null;
  const poundFee = view.impound[v.id] ?? 0;

  async function drive(to: Place) {
    if (!v) return;
    setBusy(true);
    setError(null);
    try {
      const r = await driveTo(v.id, to, parking);
      if (!r.ok) {
        setError(transportError(r.error));
        return;
      }
      bridge.emit("life:changed", undefined);
      for (const c of r.challans)
        toast(`Challan! ${CHALLANS[c.offence].label}: ${formatRupees(c.amount)}`, "pink", "🚨");
      if (r.towed) toast("Wapas aaye toh gaadi gayab. Crane le gayi! Gaadi app se pound se chhudao.", "pink", "🏗️");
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
  const places = here && !here.busy && !towed ? driveDestinations(ncrMap, here.place, areaId) : [];
  return (
    <div class="ub">
      {view.vehicles.length > 1 && (
        <div class="ub-actions" role="tablist" aria-label="Which vehicle">
          {view.vehicles.map((x) => (
            <button
              type="button"
              key={x.id}
              role="tab"
              class={x.id === v.id ? "ub-book" : "ub-cancel"}
              aria-selected={x.id === v.id}
              onClick={() => setPicked(x.id)}
            >
              {MODELS[x.model].kind === "car" ? "🚗" : "🛵"} {MODELS[x.model].name}
            </button>
          ))}
        </div>
      )}
      <section class="ub-confirm">
        <h3>
          {spec.name} ({v.year})
        </h3>
        <p>
          Fuel {(v.fuel / MILLI).toFixed(1)}/{(tankMilli(v.model) / MILLI).toFixed(1)} {unit} · fill up at a petrol pump
        </p>
        <div class="ub-actions">
          {towed && (
            <button
              type="button"
              class="ub-book"
              disabled={busy}
              onClick={() => void act(() => releaseVehicle(v.id), "Gaadi pound se wapas. Agli baar lot mein.")}
            >
              Towed! Release from the pound · {formatRupees(poundFee)}
            </button>
          )}
          <button
            type="button"
            class="ub-cancel"
            disabled={busy}
            onClick={() => void act(() => renewPapers(v.id, "puc"), "PUC renewed.")}
          >
            PUC: {left(v.pucUntil, view.now)} · renew {formatRupees(spec.puc)}
          </button>
          <button
            type="button"
            class="ub-cancel"
            disabled={busy}
            onClick={() => void act(() => renewPapers(v.id, "insurance"), "Third-party insurance renewed for a year.")}
          >
            Insurance: {left(v.insuredUntil, view.now)} · {formatRupees(spec.insurance)}
          </button>
          {!v.rcTransferred && (
            <button
              type="button"
              class="ub-cancel"
              disabled={busy}
              onClick={() => void act(() => transferRc(v.id), "RC ab aapke naam. Smart card post se aayega.")}
            >
              RC in seller's name · transfer {formatRupees(rcTransferFee(v.model))}
            </button>
          )}
          {spec.kind === "two-wheeler" && !v.helmet && (
            <button
              type="button"
              class="ub-cancel"
              disabled={busy}
              onClick={() => void act(() => buyHelmet(v.id), "ISI helmet bought. Ab pehno bhi.")}
            >
              Buy helmet {formatRupees(HELMET_PRICE)}
            </button>
          )}
        </div>
      </section>
      {missing.length > 0 && licenceSection}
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
            {p === "lot" ? "Paid parking (malls, markets, CP dearer)" : "Street (towing risk)"}
          </button>
        ))}
      </div>
      {here?.busy && <p class="ub-wait">{transportError("in_transit")}</p>}
      {towed && <p class="ub-wait">{transportError("impounded")}</p>}
      <ul class="ub-list">
        {places.map((d) => {
          const km = d.km;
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
                    {km} km · {driveMinutes(v.model, km)} min
                    {parking === "lot" ? ` · parking ${formatRupees(parkingFee(v.model, "lot", d.place))}` : ""} ·{" "}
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
