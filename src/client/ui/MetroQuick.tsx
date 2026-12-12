import { useEffect, useRef, useState } from "preact/hooks";
import { addGameMinutes } from "../../shared/clock";
import { clockText, gameMoment, inService, nextTrains, originDepartures } from "../../shared/metro-rules";
import { placeKey } from "../../shared/travel";
import type { Bridge } from "../bridge";
import {
  currentJourney,
  endJourney,
  lineOf,
  nextLeg,
  setInsideHint,
  startJourney,
  stationName,
} from "../metro/journey";
import { DWELL } from "../metro/platform";
import { travelTo } from "../net/api";
import { metroError, rechargeCard, rideTrain, tapIn, tapOut } from "../net/metro";
import { toast } from "../toasts";

type Status = { title: string; detail?: string; steps: { text: string; done: boolean }[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The quick way for a Player with a Smart Card: from the map, the same journey a station walk
 * would make (tap in, wait for the timetabled train, ride, change, tap out), run step by step
 * with the board shown here instead of walking the concourse. The map draws each ride.
 */
export function MetroQuick({ bridge }: { bridge: Bridge }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [low, setLow] = useState<{ due: number; stationId: string } | null>(null);
  const running = useRef(false);

  useEffect(
    () =>
      bridge.on("metro:quick", ({ stationId }) => {
        if (running.current) return;
        running.current = true;
        void step(stationId).finally(() => {
          running.current = false;
        });
      }),
    [bridge],
  );

  /** Gives up on the quick way: the journey carries on on foot in this station. */
  function walkIt(stationId: string) {
    const j = currentJourney();
    if (j) startJourney({ ...j, mode: "walk" });
    setStatus(null);
    setLow(null);
    bridge.emit("map:enter", { kind: "station", id: stationId });
  }

  function stop(message: string, stationId: string) {
    toast(message, "pink", "!");
    endJourney();
    setStatus(null);
    bridge.emit("map:enter", { kind: "station", id: stationId });
  }

  async function step(stationId: string): Promise<void> {
    const journey = currentJourney();
    if (!journey) return;
    const leg = nextLeg(stationId, journey);
    const here = stationName(stationId);
    const steps: Status["steps"] = [];
    const show = (title: string, detail?: string) =>
      setStatus({ title, ...(detail ? { detail } : {}), steps: [...steps] });

    // At the last station, or crossing a walking link: out through the gates.
    if (!leg || leg.kind === "walk") {
      show(`${here}: gate pe tap out…`);
      const out = await tapOut();
      if (!out.ok && out.error === "card_low") {
        setLow({ due: Number(out.body.due ?? 0), stationId });
        show(`${here}: card mein balance kam hai`, `Kiraya ₹${String(out.body.due ?? "")}. Recharge karo.`);
        return;
      }
      if (out.ok) {
        setInsideHint(false);
        bridge.emit("life:changed", undefined);
        toast(
          `Tap out · kiraya ₹${out.charged}${out.state.card ? ` · card ₹${out.state.card.balance}` : ""}`,
          "gold",
          "🚇",
        );
      } else if (out.error !== "not_inside") return stop(metroError(out.error), stationId);
      const to = leg?.kind === "walk" ? ({ kind: "station", id: leg.to } as const) : journey.to;
      if (placeKey(to) === placeKey({ kind: "station", id: stationId })) {
        endJourney();
        setStatus(null);
        bridge.emit("map:enter", to);
        return;
      }
      show(leg ? `Skywalk se ${stationName(leg.to)}…` : `Paidal ${journey.toName}…`);
      const walk = await travelTo(to);
      if (!walk.ok) return stop(metroError(walk.error), stationId);
      if (!leg) endJourney();
      setStatus(null);
      bridge.emit("travel:started", { place: walk.place, trip: walk.trip, now: walk.now });
      return;
    }

    const line = lineOf(leg.lineId);
    if (!line) return stop("Yeh line nahi mili.", stationId);
    const terminus = stationName(
      leg.heading === "up" ? (line.stations.at(-1) as string) : (line.stations[0] as string),
    );

    // Through the gates, if not already inside.
    show(`${here}: AFC gate`, "Card tap…");
    if (!inService(line, stationId, gameMoment(Date.now()))) {
      const m = gameMoment(Date.now());
      const first = originDepartures(line.id, m.weekday)[0];
      return stop(`${line.name} band hai. Pehli train ${first === undefined ? "subah" : clockText(first)}.`, stationId);
    }
    const tapped = await tapIn("card");
    if (tapped.ok) {
      setInsideHint(true);
      steps.push({ text: `Tap in at ${here} · card ₹${tapped.state.card?.balance ?? 0}`, done: true });
    } else if (tapped.error !== "inside") {
      return stop(metroError(tapped.error), stationId);
    }

    // Wait on the platform for the next train, by the timetable.
    for (;;) {
      const m = gameMoment(Date.now());
      const call = nextTrains(line, stationId, leg.heading, m, 1, DWELL / 2)[0];
      if (!call) return walkIt(stationId);
      if (call.inMinutes <= 0) break;
      const mins = Math.ceil(call.inMinutes);
      show(
        `${line.name} · platform`,
        `Next train to ${terminus}: ${mins <= 1 ? "arriving" : `${mins} min`} (${clockText(call.at)})`,
      );
      const until = addGameMinutes(Date.now(), Math.min(call.inMinutes, 0.5)) - Date.now();
      await sleep(Math.max(150, until));
    }
    show(
      `${line.name}: doors opening`,
      `Board! ${stationName(leg.to)} tak, ${leg.stops} ${leg.stops === 1 ? "station" : "stations"}`,
    );
    await sleep(900);
    const ride = await rideTrain(line.id, leg.to);
    if (!ride.ok) return stop(metroError(ride.error), stationId);
    steps.push({ text: `${line.name} → ${stationName(leg.to)}`, done: true });
    setStatus({ title: `On the ${line.name}`, detail: `Agla station… ${stationName(leg.to)} tak`, steps });
    bridge.emit("travel:started", ride.view);
    // The map runs the ride; arriving sends metro:quick again for the next step.
  }

  if (!status) return null;
  return (
    <div class="metro-quick" role="status" aria-live="polite">
      <b>{status.title}</b>
      {status.detail && <div>{status.detail}</div>}
      {status.steps.length > 0 && (
        <ol>
          {status.steps.map((s) => (
            <li key={s.text} data-done={s.done}>
              {s.text}
            </li>
          ))}
        </ol>
      )}
      {low && (
        <button
          type="button"
          onClick={async () => {
            const amount = Math.max(100, Math.ceil(low.due / 50) * 50);
            const r = await rechargeCard(amount);
            if (!r.ok) {
              toast(metroError(r.error), "pink", "!");
              return;
            }
            bridge.emit("life:changed", undefined);
            setLow(null);
            bridge.emit("metro:quick", { stationId: low.stationId });
          }}
        >
          Recharge ₹{Math.max(100, Math.ceil(low.due / 50) * 50)} aur tap out
        </button>
      )}
    </div>
  );
}
