import { useEffect, useState } from "preact/hooks";
import { CARD, cardFare, gameMoment } from "../../shared/metro-rules";
import type { MetroState } from "../../shared/metro-trip";
import type { Bridge, TravelChoice } from "../bridge";
import { type Journey, startJourney, stationName } from "../metro/journey";
import { travelTo } from "../net/api";
import { fetchMetro } from "../net/metro";
import { toast } from "../toasts";
import "./TravelPanel.css";
import { IN_CLASS } from "../net/in-class";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const ERRORS: Record<string, string> = {
  insufficient_funds: "Not enough money in the bank for this fare.",
  in_transit: "You are already on the way somewhere.",
  in_class: IN_CLASS,
  no_life: "Start a Life first.",
  unauthorized: "Sign in first.",
  same_place: "You are already here.",
  no_route: "The metro does not go there.",
  inside_metro: "You are inside the metro gates. Tap out first.",
  take_the_metro: "That is a metro ride: go through the station.",
};

/** The line under the title: what is here, and whether it is a new city. */
export function sheetNote(choice: TravelChoice): string {
  const outlets = choice.outlets ?? [];
  const what = outlets.length > 0 ? `Yahan: ${outlets.slice(0, 5).join(", ")}` : "Chai tapri, metro gate, auto stand.";
  if (choice.here) return `Aap yahin ho. ${what}`;
  return `${choice.newCity ? "Naya shehar! Pehli baar jaoge. " : ""}${what}`;
}

/**
 * The button when the Player is already at the place: Home opens its door, but a hub or a
 * station opens its street, so "Andar chalo" (go in) would promise a room that is not there.
 */
export function enterLabel(place: TravelChoice["place"]): string {
  return place.kind === "home" ? "Ghar chalo" : "Gali mein chalo";
}

/**
 * The trip sheet for the place picked on the NCR Map: it springs up from the bottom with the
 * place's lines, what is there, the fare, time and stops, and a button to go.
 */
export function TravelPanel({ bridge }: { bridge: Bridge }) {
  const [choice, setChoice] = useState<TravelChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metro, setMetro] = useState<MetroState | null>(null);

  useEffect(
    () =>
      bridge.on("map:select", (next) => {
        setChoice(next);
        setError(null);
        void fetchMetro().then(setMetro);
      }),
    [bridge],
  );

  if (!choice) return null;

  const close = () => {
    setChoice(null);
    bridge.emit("map:deselect", undefined);
    bridge.emit("panel:closed", undefined);
  };

  /**
   * A metro journey: remember it, then get to the first station. Already there: straight in
   * (or, on the quick way, straight on). Elsewhere: walk to it first; arriving carries on.
   */
  async function ride(c: TravelChoice, mode: Journey["mode"]) {
    const plan = c.plan;
    if (!plan?.fromStationId || !plan.toStationId) return;
    startJourney({ to: c.place, toName: c.name, finalStationId: plan.toStationId, mode });
    const start = { kind: "station", id: plan.fromStationId } as const;
    if (plan.from?.kind === "station" && plan.from.id === plan.fromStationId) {
      setChoice(null);
      bridge.emit("map:enter", start);
      return;
    }
    await go({ ...c, place: start, name: stationName(plan.fromStationId) }, true);
  }

  async function go(c: TravelChoice, toStation = false) {
    setBusy(true);
    setError(null);
    try {
      const result = await travelTo(c.place);
      if (!result.ok) {
        setError(ERRORS[result.error] ?? `Could not travel (${result.error}).`);
        return;
      }
      bridge.emit("travel:started", { place: result.place, trip: result.trip, now: result.now });
      bridge.emit("life:changed", undefined);
      toast(toStation ? `Pehle ${c.name} station, paidal` : `Chalo! Off to ${c.name}`, "blue", toStation ? "🚶" : "🚇");
      setChoice(null);
    } finally {
      setBusy(false);
    }
  }

  const { plan } = choice;
  return (
    <div class="travel-panel" role="dialog" aria-label={`Travel to ${choice.name}`} key={choice.name}>
      <button type="button" class="travel-close" aria-label="Close" onClick={close}>
        ×
      </button>
      <h2>{choice.name}</h2>
      {(choice.lines ?? []).length > 0 && (
        <div class="travel-chips">
          {(choice.lines ?? []).map((l) => (
            <span key={l.name} style={{ background: l.colour }}>
              {l.name}
            </span>
          ))}
        </div>
      )}
      <p class="travel-note">{sheetNote(choice)}</p>
      {choice.here ? null : plan ? (
        <>
          <div class="travel-stats">
            <div>
              Kiraya<b>{plan.fare > 0 ? rupees(plan.fare) : "Free"}</b>
              {plan.fare > 0 && <small>card {rupees(cardFare(plan.fare, gameMoment(Date.now()).minuteOfDay))}</small>}
            </div>
            <div>
              Time<b>{plan.minutes} min</b>
            </div>
            <div>
              Stops<b>{plan.hops}</b>
            </div>
          </div>
          <p class="travel-lines">
            {plan.interchanges === 0
              ? "No change"
              : `${plan.interchanges} ${plan.interchanges === 1 ? "change" : "changes"}`}
            {plan.lineNames.length > 0 && ` · ${plan.lineNames.join(" → ")}`}
          </p>
        </>
      ) : (
        <p class="travel-lines">No trip from where you are right now.</p>
      )}
      {error && <p class="travel-error">{error}</p>}
      <div class="travel-actions">
        {choice.here ? (
          <button
            type="button"
            class="travel-go travel-go-gold"
            onClick={() => {
              setChoice(null);
              bridge.emit("map:enter", choice.place);
            }}
          >
            {enterLabel(choice.place)}
          </button>
        ) : (
          plan &&
          (plan.hops === 0 ? (
            <button type="button" class="travel-go" disabled={busy} onClick={() => go(choice)}>
              {busy ? "Chal rahe…" : "Paidal chalo!"}
            </button>
          ) : (
            <MetroButtons
              busy={busy}
              metro={metro}
              fare={plan.fare}
              startName={plan.fromStationId ? stationName(plan.fromStationId) : ""}
              atStation={plan.from?.kind === "station"}
              onWalk={() => ride(choice, "walk")}
              onQuick={() => ride(choice, "quick")}
            />
          ))
        )}
      </div>
    </div>
  );
}

/**
 * The two ways onto the metro: walk the station yourself (counter, gates, platform), or, with a
 * Smart Card that can pass the gates, let the card do it on the map. Both wait for real trains.
 */
function MetroButtons(props: {
  busy: boolean;
  metro: MetroState | null;
  fare: number;
  startName: string;
  atStation: boolean;
  onWalk: () => void;
  onQuick: () => void;
}) {
  const card = props.metro?.card;
  const quick = !!card && card.balance >= CARD.minEntryBalance;
  return (
    <>
      <p class="travel-lines">
        {props.atStation ? `${props.startName} station se` : `Pehle paidal ${props.startName} station`}
        {card ? ` · card ${rupees(card.balance)}` : " · token counter pe milega"}
      </p>
      <button type="button" class="travel-go" disabled={props.busy} onClick={props.onWalk}>
        {props.busy ? "Chal rahe…" : "Station chalo!"}
      </button>
      <button
        type="button"
        class="travel-go travel-go-gold"
        disabled={props.busy || !quick}
        title={quick ? "Tap in, train ka wait, ride, tap out: sab map pe" : "Pehle station pe Smart Card banwao"}
        onClick={props.onQuick}
      >
        {quick ? "⚡ Smart Card se seedha" : card ? "Card recharge karo" : "Smart Card nahi hai"}
      </button>
    </>
  );
}
