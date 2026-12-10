import { useEffect, useState } from "preact/hooks";
import type { Bridge, TravelChoice } from "../bridge";
import { travelTo } from "../net/api";
import { toast } from "../toasts";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const ERRORS: Record<string, string> = {
  insufficient_funds: "Not enough money in the bank for this fare.",
  in_transit: "You are already on the way somewhere.",
  no_life: "Start a Life first.",
  unauthorized: "Sign in first.",
  same_place: "You are already here.",
  no_route: "The metro does not go there.",
};

/** The trip to the place picked on the NCR Map: fare, time, changes, and a button to go. */
export function TravelPanel({ bridge }: { bridge: Bridge }) {
  const [choice, setChoice] = useState<TravelChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      bridge.on("map:select", (next) => {
        setChoice(next);
        setError(null);
      }),
    [bridge],
  );

  if (!choice) return null;

  const close = () => {
    setChoice(null);
    bridge.emit("panel:closed", undefined);
  };

  async function go(c: TravelChoice) {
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
      toast(`Chalo! Off to ${c.name}`, "blue", "🚇");
      setChoice(null);
    } finally {
      setBusy(false);
    }
  }

  const { plan } = choice;
  return (
    <div class="travel-panel" role="dialog" aria-label={`Travel to ${choice.name}`}>
      <h2>{choice.name}</h2>
      {choice.here ? (
        <p>You are here.</p>
      ) : plan ? (
        <>
          <p class="travel-fare">
            {plan.fare > 0 ? rupees(plan.fare) : "Free"} · {plan.minutes} min
          </p>
          <p>
            {plan.hops} {plan.hops === 1 ? "stop" : "stops"} ·{" "}
            {plan.interchanges === 0
              ? "no change"
              : `${plan.interchanges} ${plan.interchanges === 1 ? "change" : "changes"}`}
          </p>
          {plan.lineNames.length > 0 && <p class="travel-lines">{plan.lineNames.join(" → ")}</p>}
        </>
      ) : (
        <p>No trip from where you are right now.</p>
      )}
      {error && <p class="travel-error">{error}</p>}
      <div class="travel-actions">
        {choice.here ? (
          <button
            type="button"
            class="travel-button"
            onClick={() => {
              setChoice(null);
              bridge.emit("map:enter", choice.place);
            }}
          >
            Go in
          </button>
        ) : (
          plan && (
            <button type="button" class="travel-button" disabled={busy} onClick={() => go(choice)}>
              {busy ? "Booking…" : "Travel by metro"}
            </button>
          )
        )}
        <button type="button" class="travel-button" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
