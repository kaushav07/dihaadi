import { clockOffset } from "../../shared/clock";
import type { RideMode, RideQuote } from "../../shared/ride";
import type { LocationView, Place, Trip } from "../../shared/travel";
import type { FoodOrder } from "../../shared/zwiggy";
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

/** What a driver (or Ubar) says the ride costs from where the Player is. */
export type QuoteResult = { ok: true; from: Place; quote: RideQuote } | { ok: false; error: string };

export type RideRequest = { to: Place; mode: RideMode; driver?: number; haggles?: number };

async function postJson(path: string, body: unknown): Promise<{ res: Response; body: Record<string, unknown> }> {
  const res = await apiFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { res, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

const errorOf = (res: Response, body: Record<string, unknown>) =>
  typeof body.error === "string" ? body.error : `http_${res.status}`;

/** Asks the fare; `haggles` is how many times the Player has bargained with this driver. */
export async function quoteRide(req: RideRequest): Promise<QuoteResult> {
  const { res, body } = await postJson("/api/ride/quote", req);
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as { from: Place; quote: RideQuote }) };
}

export type RideResult =
  | { ok: true; place: Place; trip: Trip; now: number; quote: RideQuote; bankBalance: number }
  | { ok: false; error: string; quote?: RideQuote };

/** Gets in at the agreed fare; the server works the fare out again and takes it. */
export async function bookRide(req: RideRequest & { fare: number }): Promise<RideResult> {
  const { res, body } = await postJson("/api/ride", req);
  if (!res.ok) return { ok: false, error: errorOf(res, body), quote: body.quote as RideQuote | undefined };
  return { ok: true, ...(body as Omit<Extract<RideResult, { ok: true }>, "ok">) };
}

export type FoodOrderView = { order: FoodOrder | null; delivered: boolean; now: number };

/** The Player's latest Zwiggy order. */
export async function fetchFoodOrder(): Promise<FoodOrderView | null> {
  const res = await apiFetch("/api/food/order");
  return res.ok ? ((await res.json()) as FoodOrderView) : null;
}

/** Orders a dish; the server charges the menu price. */
export async function orderFood(
  itemId: string,
): Promise<({ ok: true; bankBalance: number } & FoodOrderView) | { ok: false; error: string }> {
  const { res, body } = await postJson("/api/food/order", { itemId });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as FoodOrderView & { bankBalance: number }) };
}

export type SideQuestState = {
  questId: string;
  status: "accepted" | "done";
  acceptedAt: number;
  doneAt: number | null;
  reward: number;
};

export type QuestsToday = { day: string; hour: number; now: number; quests: SideQuestState[] };

/** Today's side quests: the ones the Player accepted or did on this game day. */
export async function fetchQuests(): Promise<QuestsToday | null> {
  const res = await apiFetch("/api/quests");
  return res.ok ? ((await res.json()) as QuestsToday) : null;
}

/** Takes a side quest on; the server checks the Player is where the giver is, in their hours. */
export async function acceptQuest(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { res, body } = await postJson(`/api/quests/${id}/accept`, {});
  return res.ok ? { ok: true } : { ok: false, error: errorOf(res, body) };
}

export type QuestProof = { score?: number; count?: number; choice?: number };

export type QuestCompleted = { ok: true; reward: number; line: string | null; bankBalance: number };

/** Hands in what the Player did; the server checks it and pays the reward once. */
export async function completeQuest(
  id: string,
  proof: QuestProof,
): Promise<QuestCompleted | { ok: false; error: string }> {
  const { res, body } = await postJson(`/api/quests/${id}/complete`, proof);
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<QuestCompleted, "ok">) };
}
