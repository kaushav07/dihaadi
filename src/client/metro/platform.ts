import type { TrainCall } from "../../shared/metro-rules";

/**
 * How a train at the platform looks at a moment, in game minutes. The World Clock runs 30 times
 * faster than real time, so a real 30-second dwell would be one real second; the game keeps the
 * doors open for DWELL game minutes (about six real seconds) so a Player can make it.
 */
export const APPROACH = 1;
export const DWELL = 3;
export const LEAVE = 1;
/** Doors open a little after the train stops and close a little before it leaves. */
const DOORS_OPEN_AT = 0.3;
const DOORS_CLOSE_AT = DWELL - 0.5;

export type TrainPhase =
  | { phase: "away" }
  | { phase: "arriving"; t: number }
  | { phase: "stopped"; doors: "opening" | "open" | "closing"; t: number }
  | { phase: "leaving"; t: number };

/** Where the next train is, from its call (`at`, minutes after midnight) and the minute now. */
export function trainPhase(call: Pick<TrainCall, "at"> | undefined, minuteNow: number): TrainPhase {
  if (!call) return { phase: "away" };
  const since = minuteNow - call.at;
  if (since < -APPROACH) return { phase: "away" };
  if (since < 0) return { phase: "arriving", t: 1 + since / APPROACH };
  if (since < DWELL) {
    const doors = since < DOORS_OPEN_AT ? "opening" : since < DOORS_CLOSE_AT ? "open" : "closing";
    const t =
      doors === "opening"
        ? since / DOORS_OPEN_AT
        : doors === "open"
          ? 1
          : 1 - (since - DOORS_CLOSE_AT) / (DWELL - DOORS_CLOSE_AT);
    return { phase: "stopped", doors, t };
  }
  if (since < DWELL + LEAVE) return { phase: "leaving", t: (since - DWELL) / LEAVE };
  return { phase: "away" };
}

/** True while a Player can step aboard. */
export function canBoard(p: TrainPhase): boolean {
  return p.phase === "stopped" && p.doors === "open";
}

/** The board's line for one direction: "Arriving", "Now boarding", "3 min", or the night's message. */
export function boardText(
  call: Pick<TrainCall, "inMinutes" | "at" | "delayed"> | undefined,
  minuteNow: number,
): string {
  if (!call) return "No more trains today";
  const p = trainPhase(call, minuteNow);
  if (p.phase === "stopped") return p.doors === "closing" ? "Doors closing" : "Now boarding";
  if (p.phase === "arriving") return "Arriving";
  // The train pulling out is still the board's call until it is gone: not "1 min".
  if (p.phase === "leaving") return "Departing";
  const mins = Math.ceil(call.inMinutes);
  // Overnight the next train is hours off: "153 min" reads oddly, the clock time does not.
  if (mins > 60) {
    const at = ((Math.round(call.at) % 1440) + 1440) % 1440;
    return `First ${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
  }
  // Fog: trains run slow, and the board owns up to it.
  const late = call.delayed ? " fog" : "";
  return mins <= 1 ? `1 min${late}` : `${mins} min${late}`;
}

/** Characters that fit across a platform's departure board. */
export const BOARD_CHARS = 33;

/**
 * One line of the departure board: the heading arrow and terminus, then the status. A long
 * terminus ("Sarai Kale Khan - Nizamuddin") is cut short so the status never runs off the board.
 */
export function boardLine(arrow: string, terminus: string, status: string): string {
  const room = Math.max(0, BOARD_CHARS - status.length - 1);
  const where = `${arrow} ${terminus}`.slice(0, Math.min(22, room)).padEnd(Math.min(23, room + 1));
  return `${where}${status}`;
}
