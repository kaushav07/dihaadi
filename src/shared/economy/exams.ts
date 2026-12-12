import type { MonthKey } from "../pay-day";
import { seededRng } from "../world/random";
import type { Service } from "./civil-services";
import { parseMonth } from "./months";

/**
 * Exam tracks: the UPSC Civil Services (prelims, mains, interview) and the CAT. Coaching in Old
 * Rajinder Nagar, Mukherjee Nagar or Kalu Sarai, a library seat, and daily study sittings that
 * cost game hours and Energy and raise a prep score (0 to 100). Results are seeded by the Player,
 * the year and the stage, so a result is fixed once the exam is sat. Clearing the UPSC is rare
 * but possible; a good CAT percentile opens MBA-track openings. Every miss keeps the prep.
 */

export type Track = "upsc" | "cat";
export const TRACKS: readonly Track[] = ["upsc", "cat"];

export type Institute = {
  id: string;
  track: Track;
  name: string;
  /** Where it is, as the app says it. */
  where: string;
  /** Place keys that count as being there. */
  places: readonly string[];
  /** The full course fee, in rupees. */
  fee: number;
  tagline: string;
};

export const INSTITUTES: readonly Institute[] = [
  {
    id: "lakshya-ias",
    track: "upsc",
    name: "Lakshya IAS Academy",
    where: "Old Rajinder Nagar",
    places: ["station:rajendra-place", "station:karol-bagh"],
    fee: 1_40_000,
    tagline: "GS foundation + optional + test series. Chai at Bada Bazaar Road included in spirit.",
  },
  {
    id: "sankalp-ias",
    track: "upsc",
    name: "Sankalp Civils Classes",
    where: "Mukherjee Nagar",
    places: ["area:mukherjee-nagar", "station:gtb-nagar"],
    fee: 1_10_000,
    tagline: "Hindi and English medium batches. Notes so thick they need their own rickshaw.",
  },
  {
    id: "percentile-point",
    track: "cat",
    name: "Percentile Point",
    where: "Kalu Sarai",
    places: ["station:hauz-khas"],
    fee: 55_000,
    tagline: "QA, DILR, VARC. Forty mocks and one motivational speech a week.",
  },
  {
    id: "ninety-nine-plus",
    track: "cat",
    name: "NinetyNine+ Classes",
    where: "Kalu Sarai",
    places: ["station:hauz-khas"],
    fee: 42_000,
    tagline: "Small batches, big shortcuts. 'Tricks se nahi, practice se.'",
  },
];

export function instituteById(id: string): Institute | undefined {
  return INSTITUTES.find((i) => i.id === id);
}

/** A self-study library seat: AC, silence, a locker, and everyone else's ambition for company. */
export const LIBRARY = {
  name: "Ekagra Self-Study Library",
  monthly: 2_500,
  places: ["station:rajendra-place", "station:karol-bagh", "area:mukherjee-nagar", "station:gtb-nagar"],
} as const;

export type StudyMode = "home" | "library" | "class" | "mock";

/** World Clock hours, Energy and prep each kind of sitting takes and gives. */
export const STUDY: Record<StudyMode, { hours: number; energy: number; gain: number; fee: number }> = {
  home: { hours: 2, energy: 20, gain: 2.5, fee: 0 },
  library: { hours: 4, energy: 25, gain: 4, fee: 0 },
  class: { hours: 3, energy: 20, gain: 6, fee: 0 },
  mock: { hours: 3, energy: 25, gain: 3, fee: 400 },
};

/** Sittings per track a game day. */
export const SITTINGS_PER_DAY = 2;

/** Prep after a sitting: gains thin out as it nears the top; never over 100. */
export function studied(prep: number, gain: number): number {
  return Math.min(100, Math.round((prep + gain * Math.max(0.03, 1 - prep / 104)) * 100) / 100);
}

export type Attempt = {
  year: number;
  /** Where the attempt has got to: registered, then each stage cleared. */
  stage: "registered" | "prelims" | "mains";
};

export type ExamResult = { year: number; text: string; cleared: boolean; percentile?: number; rank?: number };

export type TrackState = {
  prep: number;
  /** The institute enrolled in, if any. */
  institute: string | null;
  /** The game day (`y-m-d`) of the last sitting and how many that day. */
  day: string | null;
  today: number;
  attempt: Attempt | null;
  attempts: number;
  results: ExamResult[];
  /** CAT: the best percentile. UPSC: the rank, once cleared. */
  best: number | null;
};

export type Exams = {
  upsc: TrackState;
  cat: TrackState;
  /** The library seat is paid up for this month. */
  library: MonthKey | null;
};

const NEW_TRACK: TrackState = {
  prep: 0,
  institute: null,
  day: null,
  today: 0,
  attempt: null,
  attempts: 0,
  results: [],
  best: null,
};
export const NEW_EXAMS: Exams = { upsc: NEW_TRACK, cat: NEW_TRACK, library: null };

export const EXAM_FEES: Record<Track, number> = { upsc: 100, cat: 2_600 };
export const UPSC_MAX_ATTEMPTS = 6;

/** The calendar, by month of the year. */
export const CALENDAR = {
  upsc: {
    /** Applications open January to April for that year's exam. */
    register: [1, 2, 3, 4],
    prelims: 5,
    mains: 9,
    interview: 12,
  },
  cat: { register: [7, 8, 9], exam: 11, result: 12 },
} as const;

/** Whether the form for `track` can be filled in `month`. */
export function canRegister(track: Track, month: MonthKey): boolean {
  const m = parseMonth(month).month;
  return (CALENDAR[track].register as readonly number[]).includes(m);
}

/** The cut-offs on prep plus the day's luck. Clearing all three is rare without serious prep. */
export const UPSC_CUTOFF = { prelims: 65, mains: 85, interview: 98 } as const;

/** The day's luck for a stage, about -25 to +25, seeded: three rolls averaged so the middle is likeliest. */
export function luck(playerId: string, track: Track, year: number, stage: string): number {
  const rng = seededRng(`${track}:${playerId}:${year}:${stage}`);
  const u = (rng.next() + rng.next() + rng.next()) / 3;
  return (u - 0.5) * 50;
}

/** A CAT percentile from a score on the prep scale: 60 is the middle; capped at 99.98. */
export function percentileOf(score: number): number {
  const p = 100 / (1 + Math.exp(-(score - 60) / 9));
  return Math.min(99.98, Math.max(0.5, Math.round(p * 100) / 100));
}

/** Openings a CAT percentile unlocks: none below 85, MBA-track from 85, the best bands from 97. */
export function mbaTier(percentile: number | null): "top" | "mba" | null {
  if (percentile === null) return null;
  if (percentile >= 97) return "top";
  if (percentile >= 85) return "mba";
  return null;
}

/** A mock test's percentile: the same scale as the real thing, its own luck. */
export function mockPercentile(playerId: string, prep: number, n: number): number {
  return percentileOf(prep + luck(playerId, "cat", n, "mock"));
}

export type ExamMonth = { track: TrackState; result: ExamResult | null; text: string | null };

const HOPE = [
  "Prep stays with you. Next attempt, you start ahead.",
  "Toppers rarely clear on the first try. Chai, a walk, and back to the books.",
  "Galti se seekho, ghabrao mat. The syllabus hasn't gone anywhere, and neither have you.",
];

function hope(playerId: string, year: number): string {
  return seededRng(`hope:${playerId}:${year}`).pick(HOPE);
}

/** The service an All India Rank gets. */
export function serviceFor(rank: number): Service {
  if (rank <= 180) return "IAS";
  if (rank <= 400) return "IPS";
  if (rank <= 600) return "IFS";
  return "IRS";
}

/**
 * Settles a track's exam for the month that just ended: prelims at the end of May, mains in
 * September, the interview in December (UPSC); the CAT is sat in November, its result out in
 * December. Returns the new track state and the result to tell, if any.
 */
export function settleExam(trackId: Track, t: TrackState, playerId: string, month: MonthKey): ExamMonth {
  const { year, month: m } = parseMonth(month);
  const a = t.attempt;
  if (!a || a.year !== year) return { track: t, result: null, text: null };
  if (trackId === "cat") {
    if (m === CALENDAR.cat.exam) return { track: t, result: null, text: "CAT done! Results in December. Breathe." };
    if (m !== CALENDAR.cat.result) return { track: t, result: null, text: null };
    const pct = percentileOf(t.prep + luck(playerId, "cat", year, "exam"));
    const tier = mbaTier(pct);
    const text = tier
      ? `CAT ${year}: ${pct} percentile! ${tier === "top" ? "Top B-school calls and the best MBA-track roles are open." : "MBA-track openings now show in KaamDhanda."}`
      : `CAT ${year}: ${pct} percentile. ${hope(playerId, year)}`;
    const result: ExamResult = { year, text, cleared: tier !== null, percentile: pct };
    return {
      track: {
        ...t,
        attempt: null,
        attempts: t.attempts + 1,
        results: [result, ...t.results].slice(0, 10),
        best: Math.max(t.best ?? 0, pct),
      },
      result,
      text,
    };
  }
  const stage =
    m === CALENDAR.upsc.prelims && a.stage === "registered"
      ? "prelims"
      : m === CALENDAR.upsc.mains && a.stage === "prelims"
        ? "mains"
        : m === CALENDAR.upsc.interview && a.stage === "mains"
          ? "interview"
          : null;
  if (!stage) return { track: t, result: null, text: null };
  const score = t.prep + luck(playerId, "upsc", year, stage);
  const passed = score >= UPSC_CUTOFF[stage];
  if (!passed) {
    const text = `UPSC ${year}: ${stage === "interview" ? "not in the final list this time" : `${stage} not cleared`}. ${hope(playerId, year)}`;
    const result: ExamResult = { year, text, cleared: false };
    return {
      track: { ...t, attempt: null, attempts: t.attempts + 1, results: [result, ...t.results].slice(0, 10) },
      result,
      text,
    };
  }
  if (stage !== "interview") {
    const text =
      stage === "prelims"
        ? `UPSC ${year}: prelims cleared! Mains in September. Answer-writing practice, starting now.`
        : `UPSC ${year}: mains cleared! The interview at Dholpur House is in December. Iron the shirt.`;
    return { track: { ...t, attempt: { year, stage } }, result: null, text };
  }
  const rank = Math.max(1, Math.round(900 - (score - UPSC_CUTOFF.interview) * 40));
  const service = serviceFor(rank);
  const text = `UPSC ${year}: SELECTED! All India Rank ${rank}, ${service}. Mummy-Papa are crying happy tears; the whole colony knows.`;
  const result: ExamResult = { year, text, cleared: true, rank };
  return {
    track: {
      ...t,
      attempt: null,
      attempts: t.attempts + 1,
      results: [result, ...t.results].slice(0, 10),
      best: Math.min(t.best ?? rank, rank),
    },
    result,
    text,
  };
}
