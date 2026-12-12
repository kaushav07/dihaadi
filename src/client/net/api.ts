import type { ShowView, TicketView } from "../../shared/cinema";
import { clockOffset } from "../../shared/clock";
import type { ActiveGig, GigApp, GigOffer, GigStats, GigWheels } from "../../shared/gigs";
import type { HaggleMove } from "../../shared/haggle";
import type { Needs } from "../../shared/needs";
import type { RideMode, RideQuote } from "../../shared/ride";
import type { ShopItem } from "../../shared/schema/shop";
import type { BagThing } from "../../shared/shop";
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
  | { ok: true; place: Place; trip: Trip; now: number; bankBalance: number; minutes?: number }
  | { ok: false; error: string };

/**
 * Starts a trip on foot: to or from a station, or with `mode` "walk" through a street exit to the
 * place next door. The server checks the way and takes any fare.
 */
export async function travelTo(to: Place, mode?: "walk"): Promise<TravelResult> {
  const res = await apiFetch("/api/travel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(mode ? { to, mode } : { to }),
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
/** How a purchase is paid: UPI from the bank, or the Udhaar card. */
export type PayVia = "upi" | "card";

export async function orderFood(
  itemId: string,
  pay: PayVia = "upi",
): Promise<({ ok: true; bankBalance: number } & FoodOrderView) | { ok: false; error: string }> {
  const { res, body } = await postJson("/api/food/order", { itemId, pay });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as FoodOrderView & { bankBalance: number }) };
}

// ---- Shop, needs and the bag ----

export type BagItem = {
  id: string;
  itemId: string;
  name: string;
  emoji: string;
  kind: string;
  source: string;
  availableAt: number;
};

export type ShopState = { needs: Needs; bag: BagItem[]; now: number };

/** The Player's Bhookh, Energy and bag. */
export async function fetchShop(): Promise<ShopState | null> {
  const res = await apiFetch("/api/shop");
  return res.ok ? ((await res.json()) as ShopState) : null;
}

export type BuyResult =
  | {
      ok: true;
      item: ShopItem;
      ate: boolean;
      needs?: Needs;
      bankBalance: number;
      ticked?: string[];
      /** Mood points a treat lifted (an ice cream at India Gate), once a game day. */
      moodLift?: number;
      /** A haggle won: what it saved, the bachat so far, and the mood it lifted. */
      bargain?: { saved: number; bachat: number; mood: number };
    }
  | { ok: false; error: string };

/** A haggle to buy with: the game day it began and the Player's moves (shared/haggle.ts). */
export type HaggleBuy = { day: string; moves: HaggleMove[] };

/**
 * Buys at the counter of `shop`; eats it here unless `eat` is false (goods always go in the bag).
 * Goods at a street-market stall are priced by `haggle`, replayed on the server.
 */
export async function buyItem(
  shop: string,
  itemId: string,
  eat: boolean,
  pay: PayVia = "upi",
  haggle?: HaggleBuy,
): Promise<BuyResult> {
  const { res, body } = await postJson("/api/shop/buy", { shop, itemId, eat, pay, ...(haggle ? { haggle } : {}) });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<Extract<BuyResult, { ok: true }>, "ok">) };
}

export type EatResult = { ok: true; item: BagThing & { id: string }; needs: Needs } | { ok: false; error: string };

/** Eats or drinks one of something from the bag. */
export async function eatFromBag(itemId: string): Promise<EatResult> {
  const { res, body } = await postJson("/api/shop/eat", { itemId });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<Extract<EatResult, { ok: true }>, "ok">) };
}

export type ZeptohResult =
  | { ok: true; total: number; arrivesAt: number; minutes: number; bankBalance: number }
  | { ok: false; error: string };

/** Orders groceries on Zeptoh; they land in the bag in about ten World Clock minutes. */
export async function orderZeptoh(
  basket: { itemId: string; qty: number }[],
  pay: PayVia = "upi",
): Promise<ZeptohResult> {
  const { res, body } = await postJson("/api/shop/zeptoh", { basket, pay });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<Extract<ZeptohResult, { ok: true }>, "ok">) };
}

// ---- Gigs ----

export type GigView = {
  online: GigApp | null;
  /** What the Player rides on each app's gigs. */
  wheels: Record<GigApp, GigWheels>;
  offer: GigOffer | null;
  gig: ActiveGig | null;
  stats: GigStats;
  onShift: boolean;
  rainy: boolean;
  now: number;
};

export async function fetchGigs(): Promise<GigView | null> {
  const res = await apiFetch("/api/gigs");
  return res.ok ? ((await res.json()) as GigView) : null;
}

export type GigCall<T> = ({ ok: true } & T) | { ok: false; error: string; detail: Record<string, unknown> };

/** One step of a gig (`online`, `skip`, `accept`, `ride`, `pickup`, `deliver`, `cancel`, `offline`). */
export async function gigStep<T extends Record<string, unknown>>(
  step: string,
  body: unknown = {},
): Promise<GigCall<T>> {
  const res = await postJson(`/api/gigs/${step}`, body);
  if (!res.res.ok)
    return { ok: false, error: errorOf(res.res, res.body), detail: (res.body ?? {}) as Record<string, unknown> };
  return { ok: true, ...(res.body as T) };
}

export type SideQuestState = {
  questId: string;
  status: "accepted" | "done";
  acceptedAt: number;
  doneAt: number | null;
  reward: number;
  /** Act objectives: acts counted by the server today. */
  progress: number;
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

/** Counts one act (pet, feed, shoo an animal) towards an act quest; the server keeps the count. */
export async function questAct(id: string, act: string, animal: string): Promise<number | null> {
  const { res, body } = await postJson(`/api/quests/${id}/act`, { act, animal });
  return res.ok ? (body as { progress: number }).progress : null;
}

/** Hands in what the Player did; the server checks it and pays the reward once. */
export async function completeQuest(
  id: string,
  proof: QuestProof,
): Promise<QuestCompleted | { ok: false; error: string }> {
  const { res, body } = await postJson(`/api/quests/${id}/complete`, proof);
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<QuestCompleted, "ok">) };
}

/** A mall multiplex's next shows, seats gone and prices, and the Player's tickets there. */
export type CinemaListing = {
  mall: { id: string; name: string; chain: string; status: string };
  shows: ShowView[];
  tickets: TicketView[];
  now: number;
};

export async function fetchCinema(mallId: string): Promise<CinemaListing | null> {
  const res = await apiFetch(`/api/cinema/${encodeURIComponent(mallId)}`);
  return res.ok ? ((await res.json()) as CinemaListing) : null;
}

export type TicketResult =
  | { ok: true; ticket: TicketView; bankBalance: number; hallOpen: boolean }
  | { ok: false; error: string };

/** Buys one seat at a show; the server checks the Player is at the mall and the seat is free. */
export async function buyTicket(
  mallId: string,
  showId: string,
  seat: string,
  pay: PayVia = "upi",
): Promise<TicketResult> {
  const { res, body } = await postJson("/api/cinema/ticket", { mallId, showId, seat, pay });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<Extract<TicketResult, { ok: true }>, "ok">) };
}

export type WatchResult = { ok: true; needs: Needs; movie: string } | { ok: false; error: string };

/** Sat through to the end: the film's lift, once per ticket. */
export async function finishFilm(ticketId: string): Promise<WatchResult> {
  const { res, body } = await postJson("/api/cinema/watch", { ticketId });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as Omit<Extract<WatchResult, { ok: true }>, "ok">) };
}

/** A study sitting as the API shows it. */
export type StudySitting = {
  id: string;
  kind: "course" | "self" | "exam";
  courseId: string | null;
  name: string;
  skillId: string;
  skillName: string;
  startedAt: number;
  endsAt: number;
};

/** GET /api/learning: the institute's courses, self-study, and the open sitting. */
export type LearningView = {
  institute: { name: string; tagline: string; open: number; close: number; here: boolean; openNow: boolean };
  courses: {
    id: string;
    name: string;
    skillId: string;
    skillName: string;
    fee: number;
    hours: number;
    gain: number;
    upTo: number;
    pitch: string;
    level: number;
    canLearn: boolean;
    done: number;
  }[];
  selfStudy: {
    name: string;
    hours: number;
    energy: number;
    gain: number;
    upTo: number;
    atHome: boolean;
    energyNow: number;
    skills: { skillId: string; name: string; level: number; canLearn: boolean }[];
  };
  session: StudySitting | null;
  /** What a sitting that just finished taught (set once, on the read that finished it). */
  learned: { skillId: string; skillName: string; from: number; to: number } | null;
  bankBalance: number;
  now: number;
};

/** The learning view; finishes a sitting whose time is up. Null if it cannot be read. */
export async function fetchLearning(): Promise<LearningView | null> {
  const res = await apiFetch("/api/learning");
  return res.ok ? ((await res.json()) as LearningView) : null;
}

export type StudyResult = { ok: true; session: StudySitting; needs?: Needs } | { ok: false; error: string };

/** Pays for a course at the institute (the server checks the Player is there). */
export async function enrolCourse(courseId: string, pay: PayVia = "upi"): Promise<StudyResult> {
  const { res, body } = await postJson("/api/learning/enrol", { courseId, pay });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as { session: StudySitting }) };
}

/** Walks out of the running course (nothing learned, fee kept); the Player is free again. */
export async function cancelClass(): Promise<{ ok: true } | { ok: false; error: string }> {
  const { res, body } = await postJson("/api/learning/cancel", {});
  return res.ok ? { ok: true } : { ok: false, error: errorOf(res, body) };
}

/** Starts a sitting of free tutorials on the laptop at home, for Energy. */
export async function selfStudy(skillId: string): Promise<StudyResult> {
  const { res, body } = await postJson("/api/learning/self-study", { skillId });
  if (!res.ok) return { ok: false, error: errorOf(res, body) };
  return { ok: true, ...(body as { session: StudySitting; needs: Needs }) };
}
