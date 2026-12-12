import { realToGame } from "./clock";
import type { ShopItem } from "./schema/shop";
import type { ShopId } from "./shop";
import { seededRng } from "./world/random";

/**
 * Mol-bhaav: haggling at a street-market stall. The hawker quotes high; the Player counters with
 * a quick choice or a slider; he comes down (or takes offence) and his patience runs out;
 * walking away can bring a call-back ("Arre suniye!"). Deterministic: the same seed and the same
 * moves always end at the same price, so the server replays the Player's moves to charge them,
 * never trusting a price from the client. Malls, Outlets and the kirana are fixed price.
 */

/** One haggle's hidden numbers, fixed by its seed. `price` is the going rate (the catalog price). */
export type HaggleSetup = {
  seed: string;
  price: number;
  /** His first ask: well over the going rate. */
  quote: number;
  /** The least he will take. Under the going rate: a good haggler beats it. */
  floor: number;
  /** How many counter-offers he will sit through. */
  patience: number;
};

export type HaggleMove = { kind: "offer"; amount: number } | { kind: "accept" } | { kind: "walk" };

/**
 * `open`: haggling; `deal`: sold at `price`; `callback`: the Player walked off and he called
 * them back with a last price (`ask`); `gone`: no sale.
 */
export type HaggleStatus = "open" | "deal" | "callback" | "gone";

export type HaggleState = {
  setup: HaggleSetup;
  /** What he is asking now. */
  ask: number;
  patience: number;
  /** The Player's last offer, if any. */
  offer: number | null;
  status: HaggleStatus;
  /** What it sold for, once a deal. */
  price: number | null;
  /** What he just said. */
  line: string;
  /** Moves made so far. */
  round: number;
};

/** The most moves one haggle may take; the server rejects longer replays. */
export const HAGGLE_MAX_MOVES = 12;

/** Rounds to a price a hawker would say: 5s under 200, 10s under 1,000, 50s under 10,000, else 100s. */
export function nicePrice(n: number): number {
  const step = n < 200 ? 5 : n < 1000 ? 10 : n < 10000 ? 50 : 100;
  return Math.max(step, Math.round(n / step) * step);
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const OPENERS = [
  (q: string) => `${q}. Asli maal hai, bhaiya, haath laga ke dekho.`,
  (q: string) => `Aapke liye special rate: ${q}.`,
  (q: string) => `${q}, aur yeh bohni ka rate hai, didi.`,
  (q: string) => `Dekho, ${q} hai. Mall mein iska teen guna.`,
];
const INSULTED = [
  "Itne mein toh ghar ka bhi nahi milta!",
  "Bhaiya, itne mein toh main khud bhi nahi khareed paata.",
  "Mazaak kar rahe ho? Itna toh thaili ka hai.",
  "Arre, itne mein toh sirf dekhne ko milega.",
];
const COUNTERS = [
  (a: string) => `Chalo aapke liye ${a}.`,
  (a: string) => `${a} de do, bas. Kisi ko batana mat.`,
  (a: string) => `Achha, ${a}. Ab aur nahi.`,
  (a: string) => `Bhaiya ${a} last? Dekho, nuksaan pe de raha hoon.`,
];
const AT_FLOOR = [
  (a: string) => `Bhaiya ${a} last. Isse neeche toh lagat bhi nahi.`,
  (a: string) => `${a}, bas. Bachchon ki kasam, isse kam nahi.`,
];
const AGREED = [
  (p: string) => `Chalo, ${p}. Pehli bohni hai, aap le jao.`,
  (p: string) => `Theek hai, ${p}. Aap jaisa grahak roz aaye!`,
  (p: string) => `Le jao, ${p}. Agli baar dost ko bhi lana.`,
];
const FED_UP = [
  "Aap rehne do, bhaiya. Aap kharidne nahi, ghoomne aaye ho.",
  "Mera time ho gaya, aapka bhi. Agla grahak!",
];
const CALLBACKS = [
  (a: string) => `Arre suniye! Achha chalo, ${a}. Aapke liye.`,
  (a: string) => `Bhaiya, bhaiya! Wapas aao. ${a} final.`,
  (a: string) => `Ruko ruko! ${a} mein le jao, bohni kar do.`,
];
const LET_GO = ["Theek hai, jao. Kal naya maal aayega.", "Jao, kahin nahi milega aisa. Phir aana."];

/** A haggle's numbers for an item at its going rate. Same seed, same numbers. */
export function haggleSetup(price: number, seed: string): HaggleSetup {
  const rng = seededRng(`haggle:${seed}`);
  const quote = nicePrice(price * (1.6 + rng.next() * 0.6));
  const floor = Math.min(quote - 1, nicePrice(price * (0.72 + rng.next() * 0.13)));
  return { seed, price, quote, floor: Math.max(1, floor), patience: rng.int(3, 5) };
}

/** A new haggle: he quotes. */
export function startHaggle(price: number, seed: string): HaggleState {
  const setup = haggleSetup(price, seed);
  const line = seededRng(`haggle:${seed}:open`).pick(OPENERS)(rupees(setup.quote));
  return {
    setup,
    ask: setup.quote,
    patience: setup.patience,
    offer: null,
    status: "open",
    price: null,
    line,
    round: 0,
  };
}

/** The state after one move. A move that makes no sense now (an offer after the deal) changes nothing. */
export function haggleStep(state: HaggleState, move: HaggleMove): HaggleState {
  if (state.status === "deal" || state.status === "gone") return state;
  const rng = seededRng(`haggle:${state.setup.seed}:${state.round}:${move.kind}`);
  const next = { ...state, round: state.round + 1 };
  const { floor } = state.setup;
  if (move.kind === "accept") {
    return { ...next, status: "deal", price: state.ask, line: rng.pick(AGREED)(rupees(state.ask)) };
  }
  if (move.kind === "walk") {
    // Walking off from a fair last offer often brings him running; from a call-back, it is over.
    const close = state.offer !== null && state.offer >= floor * 0.85;
    if (state.status === "open" && close && state.ask > floor && rng.chance(0.7)) {
      const offer = state.offer ?? floor;
      const ask = Math.min(state.ask, Math.max(floor, nicePrice(offer + (state.ask - offer) * 0.25)));
      return { ...next, status: "callback", ask, line: rng.pick(CALLBACKS)(rupees(ask)) };
    }
    return { ...next, status: "gone", line: rng.pick(LET_GO) };
  }
  // An offer. Only whole rupees, at least one.
  if (state.status !== "open" || !Number.isInteger(move.amount) || move.amount < 1) return state;
  const offer = move.amount;
  if (offer >= state.ask) {
    return { ...next, offer, status: "deal", price: state.ask, line: rng.pick(AGREED)(rupees(state.ask)) };
  }
  if (offer < floor * 0.6) {
    const patience = state.patience - 2;
    if (patience <= 0) return { ...next, offer, patience: 0, status: "gone", line: rng.pick(FED_UP) };
    return { ...next, offer, patience, line: rng.pick(INSULTED) };
  }
  const target = Math.max(offer, floor);
  const give = 0.4 + rng.next() * 0.25;
  let ask = Math.max(floor, nicePrice(state.ask - (state.ask - target) * give));
  if (ask >= state.ask) ask = Math.max(floor, state.ask - nicePrice(Math.max(1, state.ask * 0.03)));
  const patience = state.patience - 1;
  // Close enough to a fair offer, or a fair offer when he is tired of talking: he takes it.
  if (offer >= floor && (patience <= 0 || ask - offer <= Math.max(5, state.setup.price * 0.08))) {
    return { ...next, offer, status: "deal", price: offer, line: rng.pick(AGREED)(rupees(offer)) };
  }
  if (patience <= 0) return { ...next, offer, ask, patience: 0, status: "gone", line: rng.pick(FED_UP) };
  const line = ask === floor ? rng.pick(AT_FLOOR)(rupees(ask)) : rng.pick(COUNTERS)(rupees(ask));
  return { ...next, offer, ask, patience, line };
}

/** Plays a whole haggle from the start. Used by the server to price a purchase. */
export function replayHaggle(price: number, seed: string, moves: readonly HaggleMove[]): HaggleState {
  return moves.reduce(haggleStep, startHaggle(price, seed));
}

/** Quick counter-offers: fractions of his first quote under the current ask, lowest first. */
export function offerChoices(state: HaggleState): number[] {
  if (state.status !== "open") return [];
  const out = new Set<number>();
  for (const f of [0.35, 0.45, 0.55, 0.7]) {
    const n = nicePrice(state.setup.quote * f);
    if (n < state.ask && (state.offer === null || n > state.offer)) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** The slider's range: from a cheeky third of the quote up to just under the ask. */
export function offerRange(state: HaggleState): { min: number; max: number; step: number } {
  const step = state.setup.price < 200 ? 5 : state.setup.price < 1000 ? 10 : 50;
  const min = Math.max(step, Math.floor((state.setup.quote * 0.3) / step) * step);
  return { min, max: Math.max(min, state.ask - step), step };
}

/** How a finished haggle went: what was paid against his first quote and the going rate. */
export type HaggleResult = {
  price: number;
  quote: number;
  /** Bachat: his first quote less what was paid. */
  saved: number;
  /** Paid no more than the going rate. */
  good: boolean;
  /** Paid well under the going rate. */
  great: boolean;
};

export function haggleResult(state: HaggleState): HaggleResult | null {
  if (state.status !== "deal" || state.price === null) return null;
  const { quote, price: rate } = state.setup;
  return {
    price: state.price,
    quote,
    saved: Math.max(0, quote - state.price),
    good: state.price <= rate,
    great: state.price <= rate * 0.85,
  };
}

/** The mood lift of a haggle won: a little for a fair price, a bit more for a steal. */
export function haggleMood(result: HaggleResult): number {
  return result.great ? 4 : result.good ? 2 : 0;
}

/** At most this many haggles lift the mood in a game day: bargaining is fun, not therapy. */
export const HAGGLE_MOOD_DAILY = 3;

/** Shops that do not bargain even though they are street vendors. */
const FIXED_VENDORS = new Set(["vendor:Galleria Cafe"]);

/**
 * Whether this item at this shop is haggled over: goods from a street-market hawker. Food at a
 * cart has its rate, and malls, Outlets, the kirana and the chemist are fixed price.
 */
export function canHaggle(shop: ShopId, item: Pick<ShopItem, "kind">): boolean {
  return shop.startsWith("vendor:") && !FIXED_VENDORS.has(shop) && item.kind === "goods";
}

/** The seed of a haggle over `itemId` at `shop` on game day `day` (`y-m-d`): one temperament a day. */
export function haggleSeed(shop: ShopId, itemId: string, day: string): string {
  return `${shop}|${itemId}|${day}`;
}

/** A haggle may finish this long (real ms) after the game day it started on turned over. */
export const HAGGLE_GRACE_MS = 10 * 60_000;

/** The game day (`y-m-d`) of a real time, for {@link haggleSeed}. */
export function haggleDay(realMs: number): string {
  const d = realToGame(realMs);
  return `${d.year}-${d.month}-${d.day}`;
}

/** The game days a haggle may have started on, as seen at real time `now`. */
export function haggleDays(now: number): string[] {
  return [...new Set([haggleDay(now), haggleDay(now - HAGGLE_GRACE_MS)])];
}
