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

/**
 * Counts a finished gig towards today's target. The bonus is paid once, on the gig that hits
 * the target.
 */
export function countOrder(app: GigApp, prev: DayCount | null, today: string): { count: DayCount; bonus: number } {
  const orders = prev?.day === today ? prev.orders + 1 : 1;
  const target = DAILY_TARGET[app];
  return { count: { day: today, orders }, bonus: orders === target.orders ? target.bonus : 0 };
}
