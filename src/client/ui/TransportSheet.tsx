import { useEffect, useState } from "preact/hooks";
import { busRoutesAt, busTrip, LIVERIES, PINK_NOTE, stopKey, stopPlace } from "../../shared/bus";
import { erickshawDestinations, erickshawFare } from "../../shared/erickshaw";
import { ncrMap } from "../../shared/map";
import { gameMoment } from "../../shared/metro-rules";
import type { Destination } from "../../shared/ride";
import { type Place, placeKey } from "../../shared/travel";
import { fillUp, fuelPrice, MILLI, MODELS, tankMilli, type VehicleState } from "../../shared/vehicle";
import { arriveBy, type Bridge, type BridgeEvents } from "../bridge";
import { bump } from "../juice";
import { fetchLocation } from "../net/api";
import {
  fetchVehicle,
  fuelUp,
  garageOf,
  type Result,
  renewPapers,
  rideBus,
  rideErickshaw,
  transportError,
  type VehicleView,
} from "../net/transport";
import { toast } from "../toasts";
import { spokenPlace } from "./AutoRide";
import "./AutoRide.css";

type Spot = BridgeEvents["transport:spot"]["spot"];

type BusOption = {
  route: string;
  to: Place;
  fare: number;
  ac: boolean;
  livery: keyof typeof LIVERIES;
  wait: number;
  ride: number;
};

/** Every ride from this stop on every route through it, as the board at the stop shows them. */
export function busOptions(place: Place, minuteOfDay: number, homeAreaId = ""): BusOption[] {
  const out: BusOption[] = [];
  for (const route of busRoutesAt(place, homeAreaId)) {
    for (const key of route.stops) {
      if (key === stopKey(place, homeAreaId)) continue;
      // Other people's Home streets are stops the bus passes, not places to go.
      const to = stopPlace(key, homeAreaId);
      if (!to) continue;
      const trip = busTrip(ncrMap, route.number, place, to, minuteOfDay, homeAreaId);
      if (typeof trip === "string") continue;
      out.push({
        route: route.number,
        to,
        fare: trip.fare,
        ac: trip.ac,
        livery: trip.livery,
        wait: trip.waitMinutes,
        ride: trip.rideMinutes,
      });
    }
  }
  return out;
}

/** How often the open bus board reads the World Clock again (a game minute is a few seconds). */
const BOARD_REFRESH_MS = 1000;

/**
 * What happens at a street's transport spots: the bus stop's board (pick a route and a stop,
 * buy the conductor's ticket), the e-rickshaw stand (pick a nearby place, take a shared seat),
 * and the petrol pump (fill up, renew the PUC). The server charges; this only asks.
 */
export function TransportSheet({ bridge, areaId }: { bridge: Bridge; areaId: string }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [here, setHere] = useState<Place | null>(null);
  const [vehicle, setVehicle] = useState<VehicleView | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(
    () =>
      bridge.on("transport:spot", ({ spot: s }) => {
        setSpot(s);
        setNote(null);
        setHere(null);
        setVehicle(null);
        void fetchLocation().then((found) => {
          if (!found) return;
          if (found.location.trip) setNote(transportError("in_transit"));
          else setHere(found.location.place);
        });
        if (s === "fuel-pump") void fetchVehicle().then((r) => r.ok && setVehicle(r));
      }),
    [bridge],
  );

  // The bus board is live: waits count down and the next bus (its livery and fare) shows up as
  // the one on the board leaves, instead of changing unseen between opening it and picking.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (spot !== "bus-stop") return;
    const id = setInterval(() => setTick((t) => t + 1), BOARD_REFRESH_MS);
    return () => clearInterval(id);
  }, [spot]);

  useEffect(() => {
    if (!spot) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!spot) return null;

  function close() {
    setSpot(null);
    bridge.emit("dialogue:closed", undefined);
  }

  /** Runs a paid call; on a trip, hands the street over to the ride. */
  async function pay<T>(el: HTMLElement, call: () => Promise<Result<T>>, done: (r: { ok: true } & T) => void) {
    bump(el);
    setBusy(true);
    try {
      const r = await call();
      if (!r.ok) setNote(transportError(r.error));
      else {
        bridge.emit("life:changed", undefined);
        done(r);
      }
    } finally {
      setBusy(false);
    }
  }

  const minute = gameMoment(Date.now()).minuteOfDay;
  const title = spot === "bus-stop" ? "DTC Bus Stop" : spot === "erickshaw" ? "E-rickshaw stand" : "Petrol pump";
  const face = spot === "bus-stop" ? "🚌" : spot === "erickshaw" ? "🛺" : "⛽";

  return (
    <div class="auto-ride" role="dialog" aria-label={title}>
      <div class="auto-ride-head">
        <span class="auto-ride-face" aria-hidden="true">
          {face}
        </span>
        <span class="auto-ride-name">{title}</span>
      </div>
      {note && <p class="auto-line auto-line-driver">{note}</p>}
      <div class="auto-ride-choices">
        {!here && !note && <p class="auto-ride-wait">…</p>}
        {here && spot === "bus-stop" && (
          <>
            {busOptions(here, minute, areaId).length === 0 && (
              <p class="auto-ride-wait">Aaj ki aakhri bus ja chuki. Auto le lo.</p>
            )}
            {busOptions(here, minute, areaId).map((o) => (
              <button
                type="button"
                key={`${o.route}-${placeKey(o.to)}`}
                class="auto-choice auto-choice-stack"
                disabled={busy}
                onClick={(e) => {
                  const el = e.currentTarget;
                  void pay(
                    el,
                    () => rideBus(o.route, o.to, o.fare),
                    (r) => {
                      toast(
                        `Route ${o.route} ka ticket: ₹${r.bus.fare} · ${LIVERIES[r.bus.livery].label}`,
                        "green",
                        "🎫",
                      );
                      setSpot(null);
                      bridge.emit("ride:started", {
                        to: r.place,
                        mode: "bus",
                        areaId,
                        livery: r.bus.livery,
                        arriveBy: arriveBy(r),
                      });
                    },
                  );
                }}
              >
                <span>
                  {o.route} → {spokenPlace(o.to, areaId)}
                </span>
                <small>
                  ₹{o.fare} · {LIVERIES[o.livery].label} · in {o.wait} min · {o.ride} min ride
                </small>
              </button>
            ))}
            <p class="auto-ride-wait">{PINK_NOTE}</p>
          </>
        )}
        {here && spot === "erickshaw" && (
          <ErickshawChoices
            destinations={erickshawDestinations(ncrMap, here, areaId)}
            areaId={areaId}
            busy={busy}
            onPick={(d, el) =>
              void pay(
                el,
                () => rideErickshaw(d.place),
                (r) => {
                  toast(
                    `₹${r.quote.fare} sawari. ${r.quote.seatsTaken} pehle se baithe the; ${r.quote.waitMinutes} min mein bhar gaya.`,
                    "green",
                    "🛺",
                  );
                  setSpot(null);
                  bridge.emit("ride:started", { to: r.place, mode: "erickshaw", areaId, arriveBy: arriveBy(r) });
                },
              )
            }
          />
        )}
        {here && spot === "fuel-pump" && vehicle && vehicle.vehicles.length === 0 && (
          <p class="auto-ride-wait">Gaadi hi nahi hai? Hawa free hai, le lo. (OldX app pe second-hand milti hai.)</p>
        )}
        {here &&
          spot === "fuel-pump" &&
          vehicle?.vehicles.map((v) => (
            <PumpChoices
              key={v.id}
              vehicle={v}
              view={vehicle}
              busy={busy}
              onFuel={(req, el) =>
                void pay(
                  el,
                  () => fuelUp(v.id, req),
                  (r) => {
                    const unit = MODELS[v.model].fuel === "cng" ? "kg" : "L";
                    toast(
                      `₹${r.rupees} ka ${(r.milli / MILLI).toFixed(2)} ${unit} daala. Meter zero se shuru tha (dekha?).`,
                      "green",
                      "⛽",
                    );
                    setVehicle({ ...vehicle, ...garageOf(r) });
                  },
                )
              }
              onPuc={(el) =>
                void pay(
                  el,
                  () => renewPapers(v.id, "puc"),
                  (r) => {
                    toast("PUC renewed. Dhuan wahi, certificate naya.", "green", "📄");
                    setVehicle({ ...vehicle, ...garageOf(r) });
                  },
                )
              }
            />
          ))}
        <button type="button" class="auto-choice auto-choice-no" disabled={busy} onClick={close}>
          <span>Rehne do</span>
        </button>
      </div>
    </div>
  );
}

function ErickshawChoices(props: {
  destinations: Destination[];
  areaId: string;
  busy: boolean;
  onPick: (d: Destination, el: HTMLElement) => void;
}) {
  if (props.destinations.length === 0) return <p class="auto-ride-wait">Yahan se koi e-rickshaw kahin nahi jaata.</p>;
  return (
    <>
      {props.destinations.map((d) => (
        <button
          type="button"
          key={placeKey(d.place)}
          class="auto-choice auto-choice-stack"
          disabled={props.busy}
          onClick={(e) => props.onPick(d, e.currentTarget)}
        >
          <span>{spokenPlace(d.place, props.areaId)}</span>
          <small>
            ₹{erickshawFare(d.km)} · {d.km} km · leaves when 4 are in
          </small>
        </button>
      ))}
    </>
  );
}

function PumpChoices(props: {
  vehicle: VehicleState;
  view: VehicleView;
  busy: boolean;
  onFuel: (req: { full: true } | { rupees: number }, el: HTMLElement) => void;
  onPuc: (el: HTMLElement) => void;
}) {
  const v = props.vehicle;
  if (v.impoundedAt !== null)
    return <p class="auto-ride-wait">{MODELS[v.model].name}: crane le gayi. Pound se chhudao (Gaadi app).</p>;
  const spec = MODELS[v.model];
  const unit = spec.fuel === "cng" ? "kg" : "L";
  const price = fuelPrice(spec.fuel, props.view.cityId);
  const full = fillUp(v.model, v.fuel, props.view.cityId);
  const pucOk = v.pucUntil > props.view.now;
  return (
    <>
      <p class="auto-ride-wait">
        {spec.name}: {(v.fuel / MILLI).toFixed(1)}/{(tankMilli(v.model) / MILLI).toFixed(1)} {unit} ·{" "}
        {spec.fuel === "cng" ? "CNG" : "Petrol"} ₹{price.toFixed(2)}/{unit}
      </p>
      {full.milli > 0 && (
        <button
          type="button"
          class="auto-choice auto-choice-go"
          disabled={props.busy}
          onClick={(e) => props.onFuel({ full: true }, e.currentTarget)}
        >
          <span>Full tank</span>
          <small>₹{full.rupees}</small>
        </button>
      )}
      {[100, 200].map((rupees) =>
        full.rupees > rupees ? (
          <button
            type="button"
            key={rupees}
            class="auto-choice"
            disabled={props.busy}
            onClick={(e) => props.onFuel({ rupees }, e.currentTarget)}
          >
            <span>₹{rupees} ka daalo</span>
            <small>
              {((rupees / price) * 1).toFixed(2)} {unit}
            </small>
          </button>
        ) : null,
      )}
      <button type="button" class="auto-choice" disabled={props.busy} onClick={(e) => props.onPuc(e.currentTarget)}>
        <span>PUC centre: {pucOk ? "renew early" : "PUC expired! Renew"}</span>
        <small>₹{spec.puc}</small>
      </button>
    </>
  );
}
