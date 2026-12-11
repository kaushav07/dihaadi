import type { MetroState } from "../../shared/metro-trip";
import type { LocationView } from "../../shared/travel";
import { apiFetch } from "../api";

export type MetroResult<T = Record<string, never>> =
  | ({ ok: true; state: MetroState; bankBalance?: number } & T)
  | { ok: false; error: string; status: number; body: Record<string, unknown> };

async function send<T>(method: string, path: string, body?: unknown): Promise<MetroResult<T>> {
  const res = await apiFetch(`/api/metro${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const error = typeof json.error === "string" ? json.error : `http_${res.status}`;
    return { ok: false, error, status: res.status, body: json };
  }
  const { card, token, inside, ...rest } = json as MetroState & Record<string, unknown>;
  return { ok: true, state: { card: card ?? null, token: token ?? null, inside: inside ?? null }, ...(rest as T) };
}

/** The Player's card, token and whether they are past the gates; null when signed out. */
export async function fetchMetro(): Promise<MetroState | null> {
  const r = await send("GET", "");
  return r.ok ? r.state : null;
}

export const buyCard = (value: number) => send<{ price: number }>("POST", "/card", { value });
export const rechargeCard = (amount: number) => send("POST", "/card/recharge", { amount });
export const buyToken = (toStationId: string) => send<{ price: number }>("POST", "/token", { toStationId });
export const tapIn = (media: "card" | "token") => send("POST", "/tap-in", { media });
export const tapOut = () => send<{ fare: number; charged: number }>("POST", "/tap-out");

/** Boards a train; the answer is the trip as /api/location shows it. */
export async function rideTrain(
  lineId: string,
  toStationId: string,
  premium = false,
): Promise<{ ok: true; view: LocationView } | { ok: false; error: string }> {
  const res = await apiFetch("/api/metro/ride", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lineId, toStationId, premium }),
  });
  const json = (await res.json().catch(() => ({}))) as LocationView & { error?: string };
  if (!res.ok) return { ok: false, error: json.error ?? `http_${res.status}` };
  return { ok: true, view: { place: json.place, trip: json.trip, now: json.now } };
}

/** What a failed metro call means, in the station's voice. */
export const METRO_ERRORS: Record<string, string> = {
  insufficient_funds: "Bank mein itne paise nahi hain.",
  no_premium: "Is train mein premium coach nahi hai.",
  card_low: "Card mein balance kam hai. Counter pe recharge karo.",
  no_card: "Smart Card nahi hai. Counter ya TVM se lo.",
  no_token: "Token nahi hai. Counter ya TVM se lo.",
  token_expired: "Token expire ho gaya (ek ghante se purana). Naya lo.",
  has_token: "Ek token pehle se hai. Pehle usse safar karo.",
  has_card: "Card pehle se hai. Recharge kar lo.",
  inside: "Aap gate ke andar ho.",
  not_inside: "Pehle gate pe tap in karo.",
  not_at_station: "Yeh kaam station pe hota hai.",
  in_transit: "Aap abhi safar mein ho.",
  no_service: "Metro band hai. Subah pehli train ka intezaar karo.",
  not_on_line: "Yeh train wahan nahi jaati.",
  invalid_amount: "Itna recharge nahi hota. ₹100 se upar, ₹50 ke multiple mein.",
  same_station: "Wahi station? Bahar hi ghoom lo.",
  no_route: "Metro wahan nahi jaati.",
};

export const metroError = (error: string) => METRO_ERRORS[error] ?? `Kuch gadbad hui (${error}).`;
