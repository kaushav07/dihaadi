import { gameMinutesBetween } from "../clock";
import { latestStamps, STAMPS, stampById } from "./stamps";

/**
 * The "My Dilli Life" share card: what a Player is happy to show friends. It names the job title
 * and a salary band, never the salary, the bank balance, an email or anything else private; the
 * client draws it to a PNG on the device and nothing is uploaded.
 */
export type ShareCard = {
  name: string;
  area: string;
  jobTitle: string | null;
  daysInDelhi: number;
  salaryBand: string;
  /** Streets, stations and Zones stood in. */
  placesVisited: number;
  stamps: number;
  totalStamps: number;
  /** The latest stamps, newest first, with their art tile. */
  topStamps: { name: string; art: number }[];
  /** Where the latest famous dish was eaten. */
  favouriteFood: string | null;
};

const BANDS: readonly [number, string][] = [
  [300_000, "₹3 LPA se kam"],
  [600_000, "₹3-6 LPA"],
  [1_000_000, "₹6-10 LPA"],
  [1_500_000, "₹10-15 LPA"],
  [2_500_000, "₹15-25 LPA"],
  [4_000_000, "₹25-40 LPA"],
];

/** A yearly CTC as a broad band, so the card never shows the exact salary. */
export function salaryBand(ctc: number | null): string {
  if (ctc === null || ctc <= 0) return "Naukri ki talaash mein";
  for (const [below, label] of BANDS) if (ctc < below) return label;
  return "₹40 LPA+";
}

/** Whole game days since the Life began (a real day is a game month, so these add up fast). */
export function daysInDelhi(startedAt: number, now: number): number {
  if (now <= startedAt) return 0;
  return Math.floor(gameMinutesBetween(startedAt, now) / (24 * 60));
}

export type CardInput = {
  name: string;
  area: string;
  job: { title: string; ctc: number } | null;
  startedAt: number;
  now: number;
  placesVisited: number;
  passport: Readonly<Record<string, number>>;
};

export function shareCard(input: CardInput): ShareCard {
  const earned = Object.keys(input.passport).filter((id) => stampById(id));
  const food = latestStamps(
    Object.fromEntries(Object.entries(input.passport).filter(([id]) => id.startsWith("food:"))),
    1,
  )[0];
  return {
    name: input.name.slice(0, 40),
    area: input.area,
    jobTitle: input.job?.title ?? null,
    daysInDelhi: daysInDelhi(input.startedAt, input.now),
    salaryBand: salaryBand(input.job?.ctc ?? null),
    placesVisited: input.placesVisited,
    stamps: earned.length,
    totalStamps: STAMPS.length,
    topStamps: latestStamps(input.passport, 3).map((s) => ({ name: s.name, art: s.art })),
    favouriteFood: food ? `${food.name}, ${food.todo}` : null,
  };
}
