import type { GigApp } from "./gigs";
import { seededRng } from "./world/random";

/**
 * A gig partner's star rating, daily incentive and how many orders the app sends. The rating is
 * a moving average (late deliveries pull it down, good ones lift it back), stored in hundredths.
 * Pure.
 */

/** New partners start at 4.80. */
export const STARS_START = 480;
/** How much one gig moves the rating: 10% weight on the newest. */
const WEIGHT = 0.1;

export function nextStars(stars: number, rating: number): number {
  return Math.round(stars * (1 - WEIGHT) + rating * 100 * WEIGHT);
}

/** Hundredths of a star a cancelled gig costs: small, but the app remembers. */
export const CANCEL_PENALTY = 5;

/** The partner rating after cancelling an accepted gig (never below 1.00). */
export function cancelStars(stars: number): number {
  return Math.max(100, stars - CANCEL_PENALTY);
}

export function starsLabel(stars: number): string {
  return (stars / 100).toFixed(2);
}

/** Chance the app has no order for you, by rating: the algorithm favours high ratings. */
export function noOrderChance(stars: number): number {
  if (stars >= 450) return 0;
  if (stars >= 420) return 0.2;
  if (stars >= 380) return 0.45;
  return 0.7;
}

/** Whether the algorithm skips you for this offer (seeded, so the server can repeat it). */
export function starvedOfOrders(stars: number, seed: string): boolean {
  return seededRng(`starve:${seed}`).chance(noOrderChance(stars));
}

/** Daily incentive per app: complete `orders` in a game day for a `bonus`. */
export const DAILY_TARGET: Readonly<Record<GigApp, { orders: number; bonus: number }>> = {
  "zwiggy-partner": { orders: 20, bonus: 300 },
  "zeptoh-rider": { orders: 20, bonus: 300 },
  rapidoo: { orders: 12, bonus: 250 },
  "ubar-driver": { orders: 10, bonus: 400 },
};

export type DayCount = { day: string; orders: number };

/** The day a count belongs to, per app: each app's target counts only its own gigs. */
function appDay(app: GigApp, today: string): string {
  return `${today}:${app}`;
}

/** How many gigs for `app` count towards today's target. */
export function ordersToday(app: GigApp, prev: DayCount | null, today: string): number {
  return prev?.day === appDay(app, today) ? prev.orders : 0;
}

/**
 * Counts a finished gig towards today's target for its app. The bonus is paid once, on the gig
 * that hits the target; gigs on another app start that app's count afresh.
 */
export function countOrder(app: GigApp, prev: DayCount | null, today: string): { count: DayCount; bonus: number } {
  const orders = ordersToday(app, prev, today) + 1;
  const target = DAILY_TARGET[app];
  return { count: { day: appDay(app, today), orders }, bonus: orders === target.orders ? target.bonus : 0 };
}
