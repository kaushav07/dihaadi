import {
  type Announcement,
  arrivingAnnouncement,
  changeFor,
  doorSide,
  nextStationAnnouncement,
} from "../audio/announce";
import { linesAt, stationName } from "./journey";

/**
 * "Agla station … hai" for a stop on the network. `riding` is the line (or lines) the train runs
 * on, so the interchange hint names only the others; without a heading the door side is the
 * stop's "up" side.
 */
export function nextStationCall(
  stationId: string,
  riding: readonly string[],
  heading: "up" | "down" = "up",
): Announcement {
  return nextStationAnnouncement({
    name: stationName(stationId),
    side: doorSide(stationId, heading),
    changeFor: changeFor(linesAt(stationId), riding),
  });
}

/** A train towards `terminusId` pulling in. */
export function arrivingCall(terminusId: string): Announcement {
  return arrivingAnnouncement(stationName(terminusId));
}

/** The lines two neighbouring stops share: the line a train between them is on. */
export function sharedLines(a: string, b: string): string[] {
  const there = new Set(linesAt(b).map((l) => l.id));
  return linesAt(a)
    .map((l) => l.id)
    .filter((id) => there.has(id));
}

/**
 * What the train says on leaving stop `k` of a ride along `stopIds`: the next station, but only
 * when it is the last one or an interchange (the game's rides are quick; a call at every stop
 * would never stop talking). Null between stops on foot, or with nothing worth saying.
 */
export function rideCall(stopIds: readonly string[], k: number): Announcement | null {
  const here = stopIds[k];
  const next = stopIds[k + 1];
  if (!here || !next) return null;
  const riding = sharedLines(here, next);
  if (riding.length === 0) return null;
  const call = nextStationCall(next, riding);
  const last = k + 1 === stopIds.length - 1;
  return last || call.en.includes("Change here") ? call : null;
}
