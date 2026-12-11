import { mulberry32, xmur3 } from "../../world/random";

export const INGREDIENTS = ["cutting", "adrak", "elaichi"] as const;
export type Ingredient = (typeof INGREDIENTS)[number];

export const CHAI_SECONDS = 40;
/** How many customers the stall can see at once. */
export const MAX_QUEUE = 3;
/** Customers to serve for a full score. */
export const CHAI_TARGET = 8;

export type Customer = { id: number; order: Ingredient[]; patience: number; left: number };
export type ChaiState = {
  rng: () => number;
  nextId: number;
  /** Seconds since the first customer. */
  time: number;
  /** Time until the next customer walks up. */
  nextIn: number;
  queue: Customer[];
  served: number;
  walkedOff: number;
  wrongServes: number;
};

/** Whether two orders are the same set of ingredients. */
export function sameOrder(a: Ingredient[], b: Ingredient[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function newOrder(rng: () => number): Ingredient[] {
  // Every cup is cutting-size; adrak and elaichi are the toppings. Half the orders add one or both.
  const out: Ingredient[] = ["cutting"];
  if (rng() < 0.6) out.push("adrak");
  if (rng() < 0.5) out.push("elaichi");
  return out;
}

export function startChai(seed: string): ChaiState {
  return {
    rng: mulberry32(xmur3(seed)),
    nextId: 0,
    time: 0,
    nextIn: 0,
    queue: [],
    served: 0,
    walkedOff: 0,
    wrongServes: 0,
  };
}

/** Moves the stall on by `dt` seconds: customers lose patience and leave, new ones arrive. */
export function tickChai(s: ChaiState, dt: number): ChaiState {
  const queue: Customer[] = [];
  let walkedOff = s.walkedOff;
  for (const c of s.queue) {
    const left = c.left - dt;
    if (left <= 0) walkedOff++;
    else queue.push({ ...c, left });
  }
  let nextIn = s.nextIn - dt;
  let nextId = s.nextId;
  while (nextIn <= 0 && queue.length < MAX_QUEUE) {
    const patience = 9 + s.rng() * 4;
    queue.push({ id: nextId++, order: newOrder(s.rng), patience, left: patience });
    nextIn += 1.8 + s.rng() * 1.6;
  }
  return { ...s, time: s.time + dt, nextIn: Math.max(0, nextIn), nextId, queue, walkedOff };
}

/** Hands over a cup. The customer who waited longest and wants exactly this gets it; otherwise it is wasted. */
export function serveChai(s: ChaiState, cup: Ingredient[]): ChaiState {
  const who = s.queue.filter((c) => sameOrder(c.order, cup)).sort((a, b) => a.left - b.left)[0];
  if (!who) return { ...s, wrongServes: s.wrongServes + 1 };
  return { ...s, served: s.served + 1, queue: s.queue.filter((c) => c.id !== who.id) };
}

/** Score 0 to 100: cups served against the target, minus wasted cups. */
export function chaiScore(s: Pick<ChaiState, "served" | "wrongServes">): number {
  return Math.max(0, Math.min(100, Math.round((100 * s.served) / CHAI_TARGET - 5 * s.wrongServes)));
}
