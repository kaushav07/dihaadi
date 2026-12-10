import { useEffect, useState } from "preact/hooks";
import type { Bridge, TravelChoice } from "../bridge";
import { travelTo } from "../net/api";
import { toast } from "../toasts";
import "./TravelPanel.css";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const ERRORS: Record<string, string> = {
  insufficient_funds: "Not enough money in the bank for this fare.",
  in_transit: "You are already on the way somewhere.",
  no_life: "Start a Life first.",
  unauthorized: "Sign in first.",
  same_place: "You are already here.",
  no_route: "The metro does not go there.",
};

/** The line under the title: what is here, and whether it is a new city. */
export function sheetNote(choice: TravelChoice): string {
  const outlets = choice.outlets ?? [];
  const what = outlets.length > 0 ? `Yahan: ${outlets.slice(0, 5).join(", ")}` : "Chai tapri, metro gate, auto stand.";
  if (choice.here) return `Aap yahin ho. ${what}`;
  return `${choice.newCity ? "Naya shehar! Pehli baar jaoge. " : ""}${what}`;
}

/**
 * The trip sheet for the place picked on the NCR Map: it springs up from the bottom with the
 * place's lines, what is there, the fare, time and stops, and a button to go.
 */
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
    bridge.emit("map:deselect", undefined);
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
      {choice.here ? (
        <button
          type="button"
          class="travel-go travel-go-gold"
          onClick={() => {
            setChoice(null);
            bridge.emit("map:enter", choice.place);
          }}
        >
          Andar chalo
        </button>
      ) : (
        plan && (
          <button type="button" class="travel-go" disabled={busy} onClick={() => go(choice)}>
            {busy ? "Booking…" : "Chalo!"}
          </button>
        )
      )}
    </div>
  );
}
