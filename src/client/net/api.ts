import { clockOffset } from "../../shared/clock";
import type { LocationView, Place, Trip } from "../../shared/travel";
import { apiFetch } from "../api";

/** The parts of a Life the game scenes need. */
export type LifeSummary = { areaId: string; bankBalance: number };

/** The signed-in Player's Life, or null when signed out or without a Life. */
export async function fetchLife(): Promise<LifeSummary | null> {
  const res = await apiFetch("/api/life");
  return res.ok ? ((await res.json()) as LifeSummary) : null;
}

/** Where the Player is, plus the measured World Clock offset (server minus client). */
export async function fetchLocation(): Promise<{ location: LocationView; offset: number } | null> {
  const sent = Date.now();
  const res = await apiFetch("/api/location");
  if (!res.ok) return null;
  const location = (await res.json()) as LocationView;
  // Assume the server read its clock halfway through the round trip.
  return { location, offset: clockOffset(location.now, (sent + Date.now()) / 2) };
}

export type TravelResult =
  | { ok: true; place: Place; trip: Trip; now: number; bankBalance: number }
  | { ok: false; error: string };

/** Starts a metro trip; the server checks the route and takes the fare. */
export async function travelTo(to: Place): Promise<TravelResult> {
  const res = await apiFetch("/api/travel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) return { ok: false, error: body.error ?? `http_${res.status}` };
  return { ok: true, ...(body as Omit<Extract<TravelResult, { ok: true }>, "ok">) };
}
