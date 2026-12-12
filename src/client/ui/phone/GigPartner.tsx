import { useEffect, useState } from "preact/hooks";
import { starsLabel } from "../../../shared/gig-rating";
import {
  type ActiveGig,
  GIG_APPS,
  type GigApp,
  type GigOffer,
  type GigWheels,
  gigLines,
  type settleGig,
} from "../../../shared/gigs";
import type { Place } from "../../../shared/travel";
import { MODELS } from "../../../shared/vehicle";
import { sfx } from "../../audio";
import { arriveBy, type Bridge } from "../../bridge";
import { placeName } from "../../game/places";
import { burst, formatRupees } from "../../juice";
import { fetchGigs, type GigView, gigStep } from "../../net/api";
import { toast } from "../../toasts";
import { phoneTime } from "./Phone";
import "./GigPartner.css";
import { IN_CLASS } from "../../net/in-class";

const ERRORS: Record<string, string> = {
  on_shift: gigLines.onShiftLines[0] ?? "You are on shift.",
  in_transit: "You are on the road. Try again when you get there.",
  in_class: IN_CLASS,
  not_at_pickup: "You are not at the pickup yet. Tap 'Ride there' and go.",
  needs_vehicle: "No wheels, no rides. Use your own, or rent one for the day.",
  insufficient_funds: "Not enough in the bank for the day's rent.",
  no_gig: "No gig on right now.",
  already_there: "You are already there.",
  not_at_drop: "This is not the drop. The customer is waiting (and typing). Tap 'Ride there'.",
  gig_in_progress: "Finish the gig you have first.",
  offer_gone: "Order assigned to another partner. He was 200 m closer.",
  offline: "You are offline.",
};

/** "your own Activa", "the company e-bike", "a rented car (₹700 a day)" */
export function wheelsText(wheels: GigWheels): string {
  switch (wheels.kind) {
    case "own":
      return `your own ${MODELS[wheels.model].name}`;
    case "company-ebike":
      return "the company e-bike (free, battery 63%)";
    case "rental":
      return `a rented ${wheels.vehicle === "car" ? "CNG cab" : "e-scooter"} (${formatRupees(wheels.fee)} a day${wheels.paid ? ", paid today" : ""})`;
  }
}

const pick = (lines: readonly string[], seed: string) =>
  lines[[...seed].reduce((n, ch) => n + ch.charCodeAt(0), 0) % lines.length] ?? "";

/** "₹55 + ₹20 rain surge" */
export function payText(offer: Pick<GigOffer, "pay" | "surge">): string {
  const surge = offer.pay.surge > 0 ? ` + ${formatRupees(offer.pay.surge)} ${offer.surge} surge` : "";
  return `${formatRupees(offer.pay.base)}${surge}`;
}

function Route({ offer, areaId }: { offer: GigOffer; areaId: string }) {
  return (
    <ol class="gp-route">
      <li>
        <span class="gp-dot gp-dot-pick" aria-hidden="true" />
        <span>
          <strong>{offer.pickupLabel}</strong>
          <small>{placeName(offer.pickup, areaId)}</small>
        </span>
      </li>
      <li>
        <span class="gp-dot gp-dot-drop" aria-hidden="true" />
        <span>
          <strong>{offer.customer}</strong>
          <small>
            {placeName(offer.drop, areaId)} · {offer.km} km
          </small>
        </span>
      </li>
    </ol>
  );
}

/**
 * A gig partner app (Zwiggy Partner, Zeptoh Rider, Rapidoo, Ubar Driver): go online, take an
 * order, go to the pickup's street, then the drop's street, and get paid. Ride gigs drive the
 * passenger there. The server checks where the Player is and pays; this shows it.
 */
export function GigPartner(props: { bridge: Bridge; app: GigApp; areaId: string; close: () => void }) {
  const { bridge, app, areaId, close } = props;
  const rules = GIG_APPS[app];
  const [view, setView] = useState<GigView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = () => fetchGigs().then(setView);
  useEffect(() => {
    void load();
  }, []);

  async function step(name: string, body: unknown = {}, el?: HTMLElement) {
    setBusy(true);
    setError(null);
    try {
      const result = await gigStep<Record<string, unknown>>(name, body);
      if (!result.ok) {
        const arrives = result.detail.arrivesAt;
        setError(
          result.error === "in_transit" && typeof arrives === "number"
            ? `Still on the road. You get there at ${phoneTime(arrives)}.`
            : (ERRORS[result.error] ?? `Could not do that (${result.error}).`),
        );
        return null;
      }
      if (el) burst(el, 12);
      return result;
    } finally {
      setBusy(false);
    }
  }

  if (!view) return <p class="phone-soon">Logging in… (OTP sent to a number you no longer use)</p>;

  const otherApp = view.online && view.online !== app ? view.online : null;
  const gig = view.gig && view.gig.app === app ? view.gig : null;
  const otherGig = view.gig && view.gig.app !== app ? view.gig : null;
  const online = view.online === app;

  async function goOnline(el: HTMLElement, rent = false) {
    const r = await step("online", rent ? { app, rent } : { app }, el);
    if (r) {
      if (rent) bridge.emit("life:changed", undefined);
      setNote(
        r.offer
          ? null
          : view && view.stats.stars < 450
            ? `No orders right now. Rating ${starsLabel(view.stats.stars)}: the algorithm is giving them to 4.5+ partners. Deliver on time to climb back.`
            : "No orders nearby. Try somewhere busier (or wait for lunch rush).",
      );
      await load();
    }
  }

  async function deliver(el: HTMLElement, active: ActiveGig) {
    const r = await step("deliver", {}, el);
    if (!r) return;
    const pay = r.pay as ReturnType<typeof settleGig> & { bonus: number };
    bridge.emit("life:changed", undefined);
    const tipLine = pay.tip > 0 ? pick(gigLines.tipLines, active.id).replace("{tip}", String(pay.tip)) : "";
    const line = pay.late ? pick(gigLines.lateLines, active.id) : tipLine || pick(gigLines.noTipLines, active.id);
    setNote(`${pick(gigLines.dropLines, active.id)} ${line}`);
    toast(
      `${rules.label}: +${formatRupees(pay.total)}${pay.tip ? ` (tip ${formatRupees(pay.tip)})` : ""}${pay.bonus ? ` + daily target bonus ${formatRupees(pay.bonus)}!` : ""} · ${"★".repeat(pay.rating)}`,
      "green",
      "💸",
    );
    await load();
  }

  /** Rides to the pickup or the drop on the gig's wheels: no fare, the time counts against the deadline. */
  async function ride(el: HTMLElement, active: ActiveGig) {
    const r = await step("ride", {}, el);
    if (!r) return;
    const wheels = r.wheels as GigWheels;
    if (active.status === "to_drop" && rules.kind === "ride") setNote(pick(gigLines.rideLines, active.id));
    const car =
      wheels.kind === "rental"
        ? wheels.vehicle === "car"
        : wheels.kind === "own" && MODELS[wheels.model].kind === "car";
    const trip = r.trip as { arrivesAt: number } | undefined;
    bridge.emit("ride:started", {
      to: r.place as Place,
      mode: "drive",
      vehicle: car ? "car" : "two-wheeler",
      areaId,
      ...(trip && typeof r.now === "number" ? { arriveBy: arriveBy({ trip, now: r.now }) } : {}),
    });
    close();
  }

  async function cancel() {
    if (!window.confirm("Cancel this gig? Your rating drops a little.")) return;
    const r = await step("cancel");
    if (r) {
      setNote("Cancelled. The algorithm has made a note. In pen.");
      // Still online: the app finds the next order at once, as "Look again" would. Quietly, since
      // it may have nothing (or the Player is still on the road) and the screen then says so.
      if (online) await gigStep("online", { app }).catch(() => null);
      await load();
    }
  }

  const wheels = view.wheels?.[app];

  const openMap = () => {
    close();
    bridge.emit("nav:map", undefined);
  };

  return (
    <div class={`gp gp-${app}`}>
      <section class="gp-stats">
        <span>
          <strong class={view.stats.stars < 420 ? "gp-low" : undefined}>★ {starsLabel(view.stats.stars)}</strong>
          <small>{view.stats.ratings} ratings</small>
        </span>
        <span>
          <strong>{view.stats.completed}</strong>
          <small>gigs</small>
        </span>
        <span>
          <strong>{formatRupees(view.stats.earned)}</strong>
          <small>earned</small>
        </span>
        {view.stats.target && (
          <span title={`Daily incentive: ${view.stats.target.orders} gigs → ${formatRupees(view.stats.target.bonus)}`}>
            <strong>
              {Math.min(view.stats.today, view.stats.target.orders)}/{view.stats.target.orders}
            </strong>
            <small>
              {view.stats.today >= view.stats.target.orders
                ? "bonus paid ✓"
                : `for +${formatRupees(view.stats.target.bonus)}`}
            </small>
          </span>
        )}
        <span>
          <strong>{view.rainy ? "🌧️" : "☀️"}</strong>
          <small>{view.rainy ? "rain surge" : "clear"}</small>
        </span>
      </section>

      {view.onShift && !gig && <p class="gp-warn">{ERRORS.on_shift} Gigs are for after hours.</p>}
      {otherApp && !otherGig && (
        <p class="gp-warn">
          You are online on {GIG_APPS[otherApp].label}. One app at a time (the phone has 14% battery).
        </p>
      )}
      {otherGig && <p class="gp-warn">You have a {GIG_APPS[otherGig.app].label} gig on. Finish it first.</p>}

      {gig ? (
        <section class="gp-card gp-active">
          <header>
            <strong>
              {gig.status === "to_pickup" ? "Go to pickup" : rules.kind === "ride" ? "Drop the passenger" : "Deliver"}
            </strong>
            <small>
              Due {phoneTime(gig.deadlineAt)} · {payText(gig)}
            </small>
          </header>
          <Route offer={gig} areaId={areaId} />
          {wheels && <p class="gp-wheels">On {wheelsText(wheels)}. No fare: the ride is part of the gig.</p>}
          <div class="gp-actions">
            <button type="button" class="gp-ghost" disabled={busy} onClick={(e) => void ride(e.currentTarget, gig)}>
              Ride there
            </button>
            {gig.status === "to_pickup" ? (
              <button
                type="button"
                class="gp-go"
                disabled={busy}
                onClick={async (e) => {
                  const el = e.currentTarget;
                  const r = await step("pickup", {}, el);
                  if (r) {
                    setNote(pick(rules.kind === "ride" ? gigLines.rideLines : gigLines.pickupLines, gig.id));
                    await load();
                  }
                }}
              >
                {rules.kind === "ride" ? "Passenger on board" : "Picked up"}
              </button>
            ) : (
              <button type="button" class="gp-go" disabled={busy} onClick={(e) => void deliver(e.currentTarget, gig)}>
                {rules.kind === "ride" ? "End ride" : "Delivered"}
              </button>
            )}
          </div>
          <div class="gp-actions">
            <button type="button" class="gp-ghost" onClick={openMap}>
              Open Maaps
            </button>
            <button type="button" class="gp-ghost" disabled={busy} onClick={() => void cancel()}>
              Cancel gig
            </button>
          </div>
        </section>
      ) : online && view.offer ? (
        <section class="gp-card gp-offer">
          <header>
            <strong>
              New {rules.kind === "ride" ? "ride" : "order"}! {payText(view.offer)}
            </strong>
            <small>
              {view.offer.pickupKm} km to pickup · {view.offer.minutes} min to finish
              {view.offer.surge ? ` · ${view.offer.surge === "rain" ? "🌧️ rain" : "🔥 peak"} surge` : ""}
            </small>
          </header>
          <Route offer={view.offer} areaId={areaId} />
          <div class="gp-actions">
            <button
              type="button"
              class="gp-ghost"
              disabled={busy}
              onClick={async () => {
                if (await step("skip")) {
                  setNote("Skipped. Your acceptance rate has been noted. By whom? By the algorithm.");
                  await load();
                }
              }}
            >
              Skip
            </button>
            <button
              type="button"
              class="gp-go"
              disabled={busy}
              onClick={async (e) => {
                const el = e.currentTarget;
                if (view.offer && (await step("accept", { offerId: view.offer.id }, el))) {
                  sfx("gig");
                  setNote(null);
                  await load();
                }
              }}
            >
              Accept
            </button>
          </div>
        </section>
      ) : online ? (
        <section class="gp-card">
          <p>Online. Waiting for orders… (stand near some restaurants, it helps)</p>
          <button type="button" class="gp-go" disabled={busy} onClick={(e) => void goOnline(e.currentTarget)}>
            Look again
          </button>
        </section>
      ) : (
        <section class="gp-card gp-offline">
          <p>
            {rules.kind === "ride"
              ? "Be your own boss. Your boss is an algorithm. Pay per km, keep 100%* (*minus everything)."
              : "Deliver happiness. Earn per order + distance + tips + surge. Helmet compulsory, respect optional."}
          </p>
          {wheels && <p class="gp-wheels">You ride {wheelsText(wheels)}.</p>}
          {wheels?.kind === "rental" && !wheels.paid ? (
            <button
              type="button"
              class="gp-go"
              disabled={busy || view.onShift || otherGig !== null}
              onClick={(e) => void goOnline(e.currentTarget, true)}
            >
              Rent for {formatRupees(wheels.fee)} today and go online
            </button>
          ) : (
            <button
              type="button"
              class="gp-go"
              disabled={busy || view.onShift || otherGig !== null}
              onClick={(e) => void goOnline(e.currentTarget)}
            >
              Go online
            </button>
          )}
        </section>
      )}

      {online && !gig && (
        <button
          type="button"
          class="gp-offline-btn"
          disabled={busy}
          onClick={async () => {
            if (await step("offline")) await load();
          }}
        >
          Go offline
        </button>
      )}
      {note && <p class="gp-note">{note}</p>}
      {error && <p class="gp-error">{error}</p>}
    </div>
  );
}
