import { useEffect, useState } from "preact/hooks";
import { autoDrivers, driverLine, driverName, outcomeLines } from "../../shared/auto-drivers";
import { ncrMap } from "../../shared/map";
import { type Destination, MAX_HAGGLES, type RideQuote, rideDestinations } from "../../shared/ride";
import { type Place, placeKey } from "../../shared/travel";
import { arriveBy, type Bridge } from "../bridge";
import { placeName, STATION_SUFFIX } from "../game/places";
import { bump } from "../juice";
import { bookRide, fetchLocation, quoteRide } from "../net/api";
import { IN_CLASS } from "../net/in-class";
import { toast } from "../toasts";
import "./AutoRide.css";

type Line = { id: number; who: "driver" | "me"; text: string };

let lineIds = 0;
const line = (who: Line["who"], text: string): Line => ({ id: ++lineIds, who, text });

type Step =
  | { at: "loading" }
  | { at: "pick"; destinations: Destination[] }
  | { at: "quote"; to: Place; quote: RideQuote; haggles: number }
  | { at: "done" };

/** Hub names that are also a metro station's name (Nehru Place, Cyber City…). */
const HUB_NAMES = new Set(ncrMap.hubs.map((h) => h.name));

/**
 * Short place names for a driver: "Rajiv Chowk", not "Rajiv Chowk metro station"; "Meerut South",
 * not "Meerut South Namo Bharat station". A station that shares its name with a hub keeps "metro", so the two never read the same in a list.
 */
export function spokenPlace(place: Place, areaId: string): string {
  const name = placeName(place, areaId);
  if (place.kind === "station") {
    const short = name.replace(STATION_SUFFIX, "");
    return HUB_NAMES.has(short) ? `${short} metro` : short;
  }
  return name.replace(/^Home \((.+)\)$/, "Ghar ($1)");
}

/** Books a ride the server has quoted, then tells the HUD and the game. Returns an error code, or null. */
export async function rideNow(
  bridge: Bridge,
  areaId: string,
  req: { to: Place; mode: "auto" | "ubar"; driver?: number; haggles?: number; fare: number },
): Promise<{ error: string; quote?: RideQuote } | null> {
  const result = await bookRide(req);
  if (!result.ok) return { error: result.error, ...(result.quote ? { quote: result.quote } : {}) };
  bridge.emit("life:changed", undefined);
  bridge.emit("ride:started", { to: result.place, mode: req.mode, areaId, arriveBy: arriveBy(result) });
  return null;
}

/**
 * Talking to an auto driver after walking up to a parked auto: pick a nearby place, hear the
 * fare, haggle once or twice (he may agree, blame the meter or refuse), then get in. The
 * server quotes and charges; this only shows the conversation.
 */
export function AutoRide({ bridge, areaId }: { bridge: Bridge; areaId: string }) {
  const [driver, setDriver] = useState<number | null>(null);
  const [step, setStep] = useState<Step>({ at: "loading" });
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);

  const say = (who: Line["who"], text: string) => setLines((l) => [...l.slice(-3), line(who, text)]);

  function close() {
    setDriver(null);
    bridge.emit("dialogue:closed", undefined);
  }

  useEffect(() => {
    if (driver === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(
    () =>
      bridge.on("auto:hail", ({ driver: d }) => {
        setDriver(d);
        setLines([line("driver", driverLine(autoDrivers.greet, d))]);
        setStep({ at: "loading" });
        fetchLocation()
          .then((found) => {
            if (!found) return close();
            if (found.location.trip) {
              setLines([line("driver", driverLine(autoDrivers.busy, d))]);
              setStep({ at: "done" });
              return;
            }
            const destinations = rideDestinations(ncrMap, found.location.place, areaId, "auto");
            if (destinations.length === 0) {
              setLines([line("driver", driverLine(autoDrivers.nowhere, d))]);
              setStep({ at: "done" });
              return;
            }
            setStep({ at: "pick", destinations });
          })
          .catch(() => close());
      }),
    [bridge, areaId],
  );

  if (driver === null) return null;

  async function ask(to: Place, haggles: number) {
    if (driver === null) return;
    setBusy(true);
    try {
      const result = await quoteRide({ to, mode: "auto", driver, haggles });
      if (!result.ok) {
        say("driver", driverLine(autoDrivers.nowhere, driver));
        setStep({ at: "done" });
        return;
      }
      const { quote } = result;
      const vars = { place: spokenPlace(to, areaId), fare: quote.fare };
      say("driver", driverLine(outcomeLines(quote.outcome), driver + haggles, vars));
      if (haggles === 0 && quote.night) say("driver", driverLine(autoDrivers.night, driver));
      if (haggles === 0 && quote.weather) say("driver", "Baarish hai, sadak pe paani bhara hai. Thoda zyada lagega.");
      setStep({ at: "quote", to, quote, haggles });
    } finally {
      setBusy(false);
    }
  }

  async function haggle(s: Extract<Step, { at: "quote" }>) {
    say("me", driverLine(autoDrivers.haggle, s.haggles + (driver ?? 0)));
    await ask(s.to, s.haggles + 1);
  }

  async function getIn(s: Extract<Step, { at: "quote" }>, el: HTMLElement) {
    if (driver === null) return;
    bump(el);
    setBusy(true);
    try {
      const failed = await rideNow(bridge, areaId, {
        to: s.to,
        mode: "auto",
        driver,
        haggles: s.haggles,
        fare: s.quote.fare,
      });
      if (!failed) {
        toast(`${driverLine(autoDrivers.off, driver)} ₹${s.quote.fare} paid`, "green", "🛺");
        setDriver(null);
        return;
      }
      if (failed.error === "fare_changed" && failed.quote) {
        say("driver", `Arre, rate badal gaya. Ab ₹${failed.quote.fare}.`);
        setStep({ ...s, quote: failed.quote });
      } else if (failed.error === "in_class") {
        say("driver", "Class chhod ke bhaagoge? Pehle padhai poori karo, phir aana.");
        toast(IN_CLASS, "pink", "📚");
        setStep({ at: "done" });
      } else if (failed.error === "insufficient_funds") {
        say("driver", driverLine(autoDrivers.broke, driver));
      } else {
        const lines =
          failed.error === "in_transit"
            ? autoDrivers.busy
            : failed.error === "driver_refused"
              ? autoDrivers.refused
              : autoDrivers.nowhere;
        say("driver", driverLine(lines, driver));
        setStep({ at: "done" });
      }
    } finally {
      setBusy(false);
    }
  }

  const refused = step.at === "quote" && step.quote.outcome === "refused";
  return (
    <div class="auto-ride" role="dialog" aria-label={`Auto: ${driverName(driver)}`}>
      <div class="auto-ride-head">
        <span class="auto-ride-face" aria-hidden="true">
          🛺
        </span>
        <span class="auto-ride-name">{driverName(driver)}</span>
        {step.at === "quote" && (
          <span class={step.quote.night ? "auto-meter auto-meter-night" : "auto-meter"}>
            Meter ₹{step.quote.meter} {step.quote.night ? "· night" : ""}
            {step.quote.weather ? " · baarish" : ""}
          </span>
        )}
      </div>
      <ol class="auto-ride-lines" aria-live="polite">
        {lines.map((l) => (
          <li key={l.id} class={`auto-line auto-line-${l.who}`}>
            {l.text}
          </li>
        ))}
      </ol>
      <div class="auto-ride-choices">
        {step.at === "loading" && <p class="auto-ride-wait">…</p>}
        {step.at === "pick" &&
          step.destinations.map((d, i) => (
            <button
              type="button"
              key={placeKey(d.place)}
              class="auto-choice"
              style={{ animationDelay: `${i * 50}ms` }}
              disabled={busy}
              onClick={() => {
                say("me", `${spokenPlace(d.place, areaId)} chaloge?`);
                void ask(d.place, 0);
              }}
            >
              <span>{spokenPlace(d.place, areaId)}</span>
              <small>{d.km} km</small>
            </button>
          ))}
        {step.at === "quote" && !refused && (
          <>
            <button
              type="button"
              class="auto-choice auto-choice-go"
              disabled={busy}
              onClick={(e) => void getIn(step, e.currentTarget)}
            >
              <span>Theek hai, chalo</span>
              <small>₹{step.quote.fare}</small>
            </button>
            {step.haggles < MAX_HAGGLES && (
              <button type="button" class="auto-choice" disabled={busy} onClick={() => void haggle(step)}>
                <span>Thoda kam karo?</span>
                <small>haggle</small>
              </button>
            )}
          </>
        )}
        <button type="button" class="auto-choice auto-choice-no" disabled={busy} onClick={close}>
          <span>{refused || step.at === "done" ? "Theek hai, doosra auto…" : "Rehne do"}</span>
        </button>
      </div>
    </div>
  );
}
