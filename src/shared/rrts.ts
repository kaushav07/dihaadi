import { ncrMap } from "./map";
import { premiumFare, tableFare } from "./metro-fares";

/**
 * Namo Bharat (RRTS) runs its own fare gates, apart from the Delhi Metro's: a QR ticket bought
 * at its ticket machines or on the phone, or an NCMC card (the game's Smart Card is one). Metro
 * tokens do not open them. At the three interchanges (Sarai Kale Khan, New Ashok Nagar, Anand
 * Vihar) a Player taps out of one system and into the other.
 */
export type GateSystem = "dmrc" | "rrts";

export const RRTS_LINE = "namo-bharat";

/** Whose gates lead to a line's platforms. */
export function gateSystem(lineId: string): GateSystem {
  return lineId === RRTS_LINE ? "rrts" : "dmrc";
}

/** The gate systems a station has: the Delhi Metro's, Namo Bharat's, or both at an interchange. */
export function systemsAt(stationId: string): GateSystem[] {
  const out = new Set<GateSystem>();
  for (const line of ncrMap.lines) if (line.stations.includes(stationId)) out.add(gateSystem(line.id));
  return (["dmrc", "rrts"] as const).filter((s) => out.has(s));
}

/** The gates a Player meets first at a station: the metro's where there are both. */
export function defaultSystem(stationId: string): GateSystem {
  return systemsAt(stationId)[0] ?? "dmrc";
}

export function isRrtsStation(stationId: string): boolean {
  return systemsAt(stationId).includes("rrts");
}

/** The Namo Bharat station a Player stands at (not mid-trip), where a phone QR ticket starts by default. */
export function rrtsStationHere(location: { place: { kind: string; id?: string }; trip: unknown } | null | undefined) {
  const place = location && !location.trip ? location.place : null;
  return place?.kind === "station" && place.id && isRrtsStation(place.id) ? place.id : null;
}

/** What to call a station: a Namo Bharat-only stop is no metro station. */
export function stationNoun(stationId: string): string {
  const systems = systemsAt(stationId);
  return systems.length === 1 && systems[0] === "rrts" ? "Namo Bharat station" : "metro station";
}

/** A QR ticket's price between two RRTS stations: the standard fare, or the premium coach's. */
export function qrFare(from: string, to: string, premium: boolean): number | null {
  return premium ? premiumFare(RRTS_LINE, from, to) : tableFare(RRTS_LINE, from, to);
}

/** The standard fare for riding Namo Bharat between two of its stations (what an NCMC card pays at the exit). */
export function rrtsFare(from: string, to: string): number | null {
  return tableFare(RRTS_LINE, from, to);
}
