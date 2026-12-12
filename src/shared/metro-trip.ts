import { FARE_BANDS, type MetroNetwork, type MetroRoute } from "./metro";
import { type Heading, headingBetween } from "./metro-rules";
import type { NcrMap } from "./schema/map";

/** The Player's metro things, as `GET /api/metro` returns them. Money in whole rupees. */
export type MetroState = {
  card: { balance: number; deposit: number } | null;
  /** A token bought for one journey, not yet dropped into a gate. */
  token: { stationId: string; fare: number; boughtAt: number } | null;
  /** An unused Namo Bharat QR ticket, bought at an RRTS ticket machine or on the phone. */
  qr: { from: string; to: string; fare: number; premium: boolean; boughtAt: number } | null;
  /**
   * Set while the Player is inside the paid area, past the gates: whose gates (`system`), and with
   * what. `tokenFare` is what a token or QR ticket covers; a QR ticket also names its stop and coach.
   */
  inside: {
    stationId: string;
    enteredAt: number;
    media: "card" | "token" | "qr";
    system: "dmrc" | "rrts";
    tokenFare: number;
    qrTo?: string;
    qrPremium?: boolean;
  } | null;
};

/** The lowest fare, charged for leaving at the station you entered. */
export const MIN_FARE = (FARE_BANDS[0] as { fare: number }).fare;

/**
 * The full fare for a journey between the gates, by the shortest route's distance. Entering and
 * leaving at the same station costs the minimum fare, as at DMRC gates.
 */
export function journeyFare(network: MetroNetwork, entryStationId: string, exitStationId: string): number | null {
  if (entryStationId === exitStationId) return MIN_FARE;
  return network.route(entryStationId, exitStationId)?.fare ?? null;
}

/**
 * Stations a token bought at `stationId` can go to: those on the lines run by the operators that
 * serve this station. A DMRC counter does not sell a ride on the Noida Aqua line (NMRC), Rapid
 * Metro Gurugram or Namo Bharat (NCRTC); a station those serve sells their tokens.
 */
export function tokenStationIds(map: Pick<NcrMap, "lines">, stationId: string): Set<string> {
  const operators = new Set(map.lines.filter((l) => l.stations.includes(stationId)).map((l) => l.operator));
  const ids = new Set<string>();
  for (const line of map.lines) if (operators.has(line.operator)) for (const id of line.stations) ids.add(id);
  ids.delete(stationId);
  return ids;
}

/** One step of a journey inside the metro: ride a line one way, or walk across to another station. */
export type JourneyLeg =
  | { kind: "ride"; lineId: string; from: string; to: string; heading: Heading; stops: number }
  | { kind: "walk"; from: string; to: string };

/** A planned route as the legs a Player rides, with which way each train runs. */
export function journeyLegs(map: Pick<NcrMap, "lines">, route: MetroRoute): JourneyLeg[] {
  const legs: JourneyLeg[] = [];
  for (const leg of route.legs) {
    if (leg.kind === "walk") {
      legs.push({ kind: "walk", from: leg.fromStationId, to: leg.toStationId });
      continue;
    }
    const from = leg.stationIds[0] as string;
    const to = leg.stationIds[leg.stationIds.length - 1] as string;
    const line = map.lines.find((l) => l.id === leg.lineId);
    const heading = line ? headingBetween(line, from, to) : null;
    legs.push({
      kind: "ride",
      lineId: leg.lineId,
      from,
      to,
      heading: heading ?? "up",
      stops: leg.stationIds.length - 1,
    });
  }
  return legs;
}
