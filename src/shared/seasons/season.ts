/**
 * Delhi's seasons, read off the World Clock's calendar. Winter is the cosy one (fog, chai,
 * shawls, moongphali), spring brings the flowers, summer the loo, then the monsoon, then the
 * pleasant weeks of October and November before the shawls come out again.
 */
export type Season = "winter" | "spring" | "summer" | "monsoon" | "autumn";

export const SEASONS: readonly Season[] = ["winter", "spring", "summer", "monsoon", "autumn"];

export type SeasonInfo = {
  name: string;
  emoji: string;
  /** One line for the HUD or the phone. */
  blurb: string;
};

export const SEASON_INFO: Record<Season, SeasonInfo> = {
  winter: { name: "Sardi", emoji: "🧣", blurb: "Shawl, chai, moongphali. Rajai se nikalna mana hai." },
  spring: { name: "Basant", emoji: "🌼", blurb: "Phool khile hain, Lodhi Garden mein selfie ki line." },
  summer: { name: "Garmi", emoji: "☀️", blurb: "Loo chal rahi hai. Nimbu pani pi, chhaon mein chal." },
  monsoon: { name: "Barsaat", emoji: "🌧️", blurb: "Pakode, chai, aur ghutno tak paani." },
  autumn: { name: "Gulabi Thand", emoji: "🍂", blurb: "Na garmi na sardi. Dilli ka best mausam." },
};

/** The season on a calendar date: winter to mid-February, spring to March, then summer, monsoon and autumn. */
export function seasonOf(d: { month: number; day: number }): Season {
  const { month, day } = d;
  if (month === 12 || month === 1 || (month === 2 && day < 15)) return "winter";
  if (month <= 3) return "spring";
  if (month <= 6) return "summer";
  if (month <= 9) return "monsoon";
  return "autumn";
}

export function isSeason(s: string): s is Season {
  return (SEASONS as readonly string[]).includes(s);
}

/** Summer heat tires you out: Energy runs down this much faster. Other seasons leave it alone. */
export const ENERGY_DRAIN: Record<Season, number> = {
  winter: 1,
  spring: 1,
  summer: 1.25,
  monsoon: 1,
  autumn: 1,
};
