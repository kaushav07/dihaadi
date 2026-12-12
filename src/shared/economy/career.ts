import type { Company, LevelId } from "../schema/companies";
import { levelIds } from "../schema/companies";
import { seededRng } from "../world/random";

/**
 * The office career: appraisal season (March self-review, April letters), the promotion ladder,
 * the toxic boss, resigning with a notice period, and switching through KaamDhanda interviews.
 * Pure; numbers in .claude/notes/world-research/life-economy.md (2026 average hike ~9.1%).
 */

/** The rungs the game talks about, with what everyone calls them. `mid` sits between Associate and Senior. */
export const CAREER_LADDER: readonly { level: LevelId; name: string }[] = [
  { level: "intern", name: "Intern" },
  { level: "junior", name: "Associate" },
  { level: "senior", name: "Senior" },
  { level: "lead", name: "Team Lead" },
  { level: "manager", name: "Manager" },
];

export function rungName(level: string): string {
  if (level === "mid") return "Associate II";
  return CAREER_LADDER.find((r) => r.level === level)?.name ?? level;
}

/** The next rung up the ladder, or null at the top (Manager and beyond). */
export function nextRung(level: string): LevelId | null {
  const at = levelIds.indexOf(level as LevelId);
  if (at < 0) return null;
  return CAREER_LADDER.find((r) => levelIds.indexOf(r.level) > at)?.level ?? null;
}

export type Rating = 1 | 2 | 3 | 4 | 5;

export const RATING_LABELS: Readonly<Record<Rating, string>> = {
  5: "Outstanding (the manager's favourite)",
  4: "Exceeds expectations",
  3: "Meets expectations (the bell curve's comfy middle)",
  2: "Needs improvement",
  1: "Performance Improvement Plan",
};

/** The raise for each rating: the 2026 average is ~9%, top performers 12-15%. */
export const HIKE_BY_RATING: Readonly<Record<Rating, number>> = { 5: 0.15, 4: 0.11, 3: 0.08, 2: 0.04, 1: 0 };
/** Extra on top of the hike when promoted. */
export const PROMOTION_BUMP = 0.1;
/** Months at a level before a rating can promote you: 12 for a 5, 24 for a 4. */
export const PROMOTION_TENURE: Readonly<Partial<Record<Rating, number>>> = { 5: 12, 4: 24 };
/** Too new to be rated this cycle. */
export const MIN_MONTHS_FOR_APPRAISAL = 3;

export type ReviewInput = {
  /** Workdays paid (present or on leave) and unpaid over the review year. */
  paidDays: number;
  unpaidDays: number;
  /** Work Item quality over the year, 0-100 each. */
  qualities: readonly number[];
  /** Boss-event goodwill, -3 to +3. */
  goodwill: number;
  /** Office life's say, in score points: the manager's mood and the self-review (see office-life.ts). */
  nudge?: number;
};

/** The appraisal score, 0-100: attendance 45%, work 55%, nudged by goodwill. */
export function appraisalScore(input: ReviewInput): number {
  const days = input.paidDays + input.unpaidDays;
  const attendance = days === 0 ? 0.9 : input.paidDays / days;
  const work = input.qualities.length === 0 ? 55 : input.qualities.reduce((a, b) => a + b, 0) / input.qualities.length;
  const goodwill = Math.max(-3, Math.min(3, input.goodwill));
  return Math.max(0, Math.min(100, Math.round(attendance * 45 + work * 0.55 + goodwill * 4 + (input.nudge ?? 0))));
}

export function ratingFor(score: number): Rating {
  if (score >= 85) return 5;
  if (score >= 72) return 4;
  if (score >= 58) return 3;
  if (score >= 45) return 2;
  return 1;
}

export type Appraisal = {
  rating: Rating;
  score: number;
  hike: number;
  promotedTo: LevelId | null;
  oldCtc: number;
  newCtc: number;
  title: string;
};

function bandOf(company: Company, level: string) {
  return company.levels.find((l) => l.level === level);
}

function roundCtc(ctc: number): number {
  return Math.round(ctc / 1_000) * 1_000;
}

/**
 * The April letter. Interns with a 3 or better are converted to Associate (a PPO) at the band's
 * floor; everyone else gets the rating's hike, and a promotion (with a bump, inside the new
 * level's band) if they have been at their level long enough.
 */
export function appraise(
  job: { level: string; ctc: number; title: string },
  company: Company,
  input: ReviewInput,
  monthsAtLevel: number,
): Appraisal {
  const score = appraisalScore(input);
  const rating = ratingFor(score);
  const hike = HIKE_BY_RATING[rating];
  const tenure = PROMOTION_TENURE[rating];
  const next = nextRung(job.level);
  const promote =
    next !== null && (job.level === "intern" ? rating >= 3 : tenure !== undefined && monthsAtLevel >= tenure);
  let newCtc = roundCtc(job.ctc * (1 + hike));
  let title = job.title;
  if (promote && next) {
    const band = bandOf(company, next);
    newCtc = roundCtc(job.ctc * (1 + hike + PROMOTION_BUMP));
    if (band) newCtc = Math.min(band.ctcMax, Math.max(band.ctcMin, newCtc));
    title = band?.title ?? title;
  }
  return { rating, score, hike, promotedTo: promote ? next : null, oldCtc: job.ctc, newCtc, title };
}

// ---- The toxic boss ----

export type BossChoice = { id: string; label: string; mood: number; goodwill: number; reply: string };
export type BossEvent = { id: string; boss: string; line: string; choices: readonly BossChoice[] };

export const BOSS_EVENTS: readonly BossEvent[] = [
  {
    id: "saturday-call",
    boss: "Khanna sir",
    line: "Saturday ko bas 'quick 2-hour call' hai. Optional hai. (It is not optional.)",
    choices: [
      {
        id: "yes",
        label: "Haan sir, ho jayega",
        mood: -6,
        goodwill: 1,
        reply: "Saturday gone. Khanna sir: 'Great team player!'",
      },
      {
        id: "polite-no",
        label: "Sir, family function hai",
        mood: 2,
        goodwill: 0,
        reply: "He sighs in Outlook. You survive.",
      },
      {
        id: "hunt",
        label: "Open KaamDhanda under the desk",
        mood: 4,
        goodwill: -1,
        reply: "Three recruiters viewed your profile. Hope!",
      },
    ],
  },
  {
    id: "credit-steal",
    boss: "Khanna sir",
    line: "Presented your deck to the VP as 'my team's idea, mostly mine'.",
    choices: [
      {
        id: "swallow",
        label: "Smile and nod",
        mood: -5,
        goodwill: 1,
        reply: "The VP thanks Khanna sir. You thank the chai.",
      },
      {
        id: "email",
        label: "Polite email with 'as discussed, my deck'",
        mood: 3,
        goodwill: 0,
        reply: "CC'd the VP. Khanna sir now replies with 'noted'.",
      },
      {
        id: "vent",
        label: "Vent to work bestie at the chai tapri",
        mood: 5,
        goodwill: -1,
        reply: "The tapri hears everything. Feels lighter.",
      },
    ],
  },
  {
    id: "leave-denied",
    boss: "Khanna sir",
    line: "Leave? Now? Release is in 'two weeks' (it has been two weeks for two months).",
    choices: [
      {
        id: "cancel",
        label: "Cancel the leave",
        mood: -7,
        goodwill: 1,
        reply: "Mummy is disappointed but understanding.",
      },
      {
        id: "insist",
        label: "Insist politely, it was approved",
        mood: 3,
        goodwill: -1,
        reply: "He approves it with a sad emoji.",
      },
      { id: "hr", label: "Loop in HR", mood: 1, goodwill: 0, reply: "HR schedules a 'connect'. Leave survives." },
    ],
  },
  {
    id: "late-night-ping",
    boss: "Khanna sir",
    line: "11:48 pm on WhatsUpp: 'Are you there?' (no context, ever).",
    choices: [
      {
        id: "reply",
        label: "Reply 'Yes sir'",
        mood: -4,
        goodwill: 1,
        reply: "It was a forward about yoga. You are now awake.",
      },
      {
        id: "morning",
        label: "Reply in the morning",
        mood: 2,
        goodwill: 0,
        reply: "'No worries' (there were worries).",
      },
      { id: "mute", label: "Mute the chat for 8 hours", mood: 4, goodwill: -1, reply: "Best sleep of the quarter." },
    ],
  },
  {
    id: "public-scolding",
    boss: "Khanna sir",
    line: "Scolds you in the stand-up for a bug from his own commit.",
    choices: [
      {
        id: "take",
        label: "Take it quietly",
        mood: -6,
        goodwill: 1,
        reply: "Your teammates send sympathetic stickers.",
      },
      {
        id: "facts",
        label: "Calmly share the commit link",
        mood: 4,
        goodwill: -1,
        reply: "Silence. Then: 'Let's take this offline.'",
      },
      {
        id: "fix",
        label: "Fix it anyway, say nothing",
        mood: -1,
        goodwill: 1,
        reply: "Fixed. Nobody knows. You know.",
      },
    ],
  },
];

/** Chance a working month brings a boss event. */
export const BOSS_EVENT_CHANCE = 0.22;

/** This month's boss event for this Player, if any. */
export function bossEventFor(playerId: string, month: string): BossEvent | null {
  const rng = seededRng(`boss:${playerId}:${month}`);
  if (!rng.chance(BOSS_EVENT_CHANCE)) return null;
  return rng.pick(BOSS_EVENTS);
}

// ---- KaamDhanda: openings and interviews ----

export type Opening = {
  id: string;
  companyId: string;
  companyName: string;
  level: LevelId;
  title: string;
  /** Band floor and ceiling for the level. */
  ctcMin: number;
  ctcMax: number;
  /** A stretch role (one rung up) needs 4 of 5 to clear. */
  stretch: boolean;
};

/** The level you can apply at: your own, Associate if you have none or are an intern. */
export function applyLevel(level: string | null): LevelId {
  if (!level || level === "intern") return "junior";
  return levelIds.includes(level as LevelId) ? (level as LevelId) : "junior";
}

/**
 * A good CAT percentile's extra opening: an MBA-track role one rung up, at a band lifted 25%
 * (40% from the 97th percentile), that needs only a fair interview, not a stretch one.
 */
export const MBA_UPLIFT = { mba: 0.25, top: 0.4 } as const;

function mbaOpening(
  month: string,
  pool: readonly Company[],
  base: LevelId,
  tier: keyof typeof MBA_UPLIFT,
): Opening | null {
  const rng = seededRng(`kaamdhanda:mba:${month}`);
  const company = pool.length > 0 ? rng.pick(pool) : null;
  const level = nextRung(base) ?? base;
  const band = company ? bandOf(company, level) : undefined;
  if (!company || !band) return null;
  const lift = 1 + MBA_UPLIFT[tier];
  return {
    id: `${month}.mba.${company.id}`,
    companyId: company.id,
    companyName: company.name,
    level,
    title: tier === "top" ? "Associate Product Manager (MBA track)" : "Management Trainee (MBA track)",
    ctcMin: roundCtc(band.ctcMin * lift),
    ctcMax: roundCtc(band.ctcMax * lift),
    stretch: false,
  };
}

/** Four openings a game month, from companies other than your own; a fifth on the MBA track after a good CAT. */
export function openingsFor(
  month: string,
  companies: readonly Company[],
  current: { companyId: string; level: string } | null,
  mba: keyof typeof MBA_UPLIFT | null = null,
): Opening[] {
  const rng = seededRng(`kaamdhanda:${month}`);
  const pool = companies.filter((c) => c.id !== current?.companyId);
  const base = applyLevel(current?.level ?? null);
  const extra = mba ? mbaOpening(month, pool, base, mba) : null;
  return rng
    .shuffle(pool)
    .slice(0, 4)
    .map((company, i) => {
      const up = rng.chance(0.3) ? nextRung(base) : null;
      const level = up ?? base;
      const band = bandOf(company, level);
      return {
        id: `${month}.${company.id}.${i}`,
        companyId: company.id,
        companyName: company.name,
        level,
        title: band?.title ?? rungName(level),
        ctcMin: band?.ctcMin ?? 0,
        ctcMax: band?.ctcMax ?? 0,
        stretch: up !== null,
      };
    })
    .concat(extra ? [extra] : []);
}

export type Question = { id: string; q: string; options: readonly string[]; answer: number };

export const QUESTIONS: readonly Question[] = [
  {
    id: "weakness",
    q: "What is your biggest weakness?",
    options: ["I work too hard", "I used to over-commit; now I plan sprints honestly", "Kuch nahi, main perfect hoon"],
    answer: 1,
  },
  {
    id: "five-years",
    q: "Where do you see yourself in five years?",
    options: ["In your chair", "Leading a small team, still shipping", "Canada"],
    answer: 1,
  },
  {
    id: "why-leave",
    q: "Why are you leaving your current company?",
    options: ["Boss toxic hai", "Looking for bigger problems and growth", "Free snacks band ho gaye"],
    answer: 1,
  },
  {
    id: "big-o",
    q: "Binary search on a sorted list of n items takes…",
    options: ["O(n)", "O(log n)", "O(n log n)"],
    answer: 1,
  },
  {
    id: "http",
    q: "Which HTTP status means 'not found'?",
    options: ["404", "500", "302"],
    answer: 0,
  },
  {
    id: "git",
    q: "You pushed a secret to git. First step?",
    options: ["Delete the file and push again", "Rotate the secret right away", "Pretend it didn't happen"],
    answer: 1,
  },
  {
    id: "sql",
    q: "Which SQL clause filters groups after GROUP BY?",
    options: ["WHERE", "HAVING", "ORDER BY"],
    answer: 1,
  },
  {
    id: "conflict",
    q: "A teammate disagrees with your design. You…",
    options: ["Escalate to the manager", "Discuss trade-offs and agree on a test", "Merge it at 2 am"],
    answer: 1,
  },
  {
    id: "expected-ctc",
    q: "Your expected CTC?",
    options: ["Jo aap theek samjhein", "Market-aligned, based on the role and my experience", "Double. Triple. Crore."],
    answer: 1,
  },
  {
    id: "notice",
    q: "Your notice period is 90 days. They want 'immediate joiners'. You say…",
    options: ["I'll negotiate an early release or a buyout", "I'll just stop going", "Immediate hi hai (it isn't)"],
    answer: 0,
  },
  {
    id: "cache",
    q: "Why put a cache in front of a database?",
    options: ["To make writes durable", "To serve repeat reads faster", "Because the architect said so"],
    answer: 1,
  },
  {
    id: "deadline",
    q: "The deadline will slip. When do you tell your lead?",
    options: ["On the deadline", "As soon as you know, with a new estimate", "Never; hope is a strategy"],
    answer: 1,
  },
];

export const QUIZ_LENGTH = 5;

/**
 * The interview's questions for this Player and opening (the same every time it is asked), each
 * with its options in a seeded order, so the right answer is not always in the same place.
 */
export function interviewQuestions(playerId: string, openingId: string): Question[] {
  return seededRng(`interview:${playerId}:${openingId}`)
    .shuffle(QUESTIONS)
    .slice(0, QUIZ_LENGTH)
    .map((q) => {
      const order = seededRng(`interview:${playerId}:${openingId}:${q.id}`).shuffle(q.options.map((_, i) => i));
      return { ...q, options: order.map((i) => q.options[i] as string), answer: order.indexOf(q.answer) };
    });
}

export function scoreInterview(questions: readonly Question[], answers: readonly number[]): number {
  return questions.reduce((n, q, i) => n + (answers[i] === q.answer ? 1 : 0), 0);
}

/** The switch hike by score; null means "we'll get back to you" (they won't). */
export function switchHike(correct: number, stretch: boolean): number | null {
  if (correct < (stretch ? 4 : 3)) return null;
  return correct >= 5 ? 0.35 : correct === 4 ? 0.25 : 0.15;
}

/** The offer: your CTC plus the hike, kept inside the opening's band (never below what you earn). */
export function offerCtc(opening: Opening, currentCtc: number | null, hike: number): number {
  const base = Math.max(currentCtc ?? 0, opening.ctcMin);
  return Math.max(currentCtc ?? 0, Math.min(opening.ctcMax, roundCtc(base * (1 + hike))));
}
