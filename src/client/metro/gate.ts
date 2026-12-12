import type { MetroState } from "../../shared/metro-trip";
import type { GateSystem } from "../../shared/rrts";

export type GateMedia = "card" | "token" | "qr";

/** What the Player taps at this station's entry gate: a QR or card at RRTS, a token or card at DMRC. */
export function gateMedia(state: MetroState | null, system: GateSystem, here: string): GateMedia | null {
  if (!state) return null;
  if (system === "rrts") return state.qr?.from === here ? "qr" : state.card ? "card" : null;
  return state.token?.stationId === here ? "token" : state.card ? "card" : null;
}

/**
 * The metro state to judge an entry gate by. When the scene's copy lets the Player through it is
 * used as it is; otherwise (not loaded yet, or stale) the server is asked once more before the
 * gate says no, so a Player who walks straight to the gate is not told to buy a ticket they hold.
 */
export async function gateState(
  current: MetroState | null,
  system: GateSystem,
  here: string,
  refetch: () => Promise<MetroState | null>,
): Promise<MetroState | null> {
  if (current?.inside || gateMedia(current, system, here)) return current;
  return (await refetch()) ?? current;
}
