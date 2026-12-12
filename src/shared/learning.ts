import { skills } from "./skills";
import type { Place } from "./travel";

/**
 * Learning without a Job: Skills otherwise grow only by working, and Postings ask for Skills.
 * A coaching institute in Laxmi Nagar sells short courses (fees and game time, a whole level),
 * and the laptop at home has free tutorials (slower, and they cost Energy). The Worker checks
 * where the Player is, takes the money and adds the level; see `src/worker/learning`.
 */

/** The coaching institute: a parody of the Laxmi Nagar coaching lanes. */
export const INSTITUTE = {
  name: "Toppers Factory Coaching Centre",
  tagline: "100% placement assistance*. *Assistance.",
  /** Its Area: also reached from Laxmi Nagar metro station. */
  areaId: "laxmi-nagar",
  stationId: "laxmi-nagar",
  /** Batches run from 8 am to 9 pm on the World Clock. */
  open: 8,
  close: 21,
} as const;

/** One short course at the institute. */
export type Course = {
  id: string;
  name: string;
  /** The Skill it teaches (from data/skills). */
  skillId: string;
  /** Fees in whole rupees. */
  fee: number;
  /** World Clock hours the batch takes. */
  hours: number;
  /** Levels it adds. */
  gain: number;
  /** A crash course takes a Skill this far, no further: past it, only work teaches. */
  upTo: number;
  pitch: string;
};

export const COURSES: readonly Course[] = [
  {
    id: "dsa-crash",
    name: "DSA crash course (150 LeetCode questions)",
    skillId: "dsa",
    fee: 2499,
    hours: 6,
    gain: 1,
    upTo: 4,
    pitch: "Reverse a linked list in your sleep. Literally: the batch starts at 7 am.",
  },
  {
    id: "core-java",
    name: "Core Java + Spring Boot weekend batch",
    skillId: "backend",
    fee: 2499,
    hours: 6,
    gain: 1,
    upTo: 4,
    pitch: "public static void main, and then lunch.",
  },
  {
    id: "web-dev",
    name: "Web development (HTML, CSS, React)",
    skillId: "frontend",
    fee: 1999,
    hours: 5,
    gain: 1,
    upTo: 4,
    pitch: "Build a to-do app. Then a better to-do app.",
  },
  {
    id: "manual-testing",
    name: "Manual + Selenium testing",
    skillId: "testing",
    fee: 1999,
    hours: 4,
    gain: 1,
    upTo: 4,
    pitch: "Learn to say 'works on my machine' from the other side.",
  },
  {
    id: "advanced-excel",
    name: "Advanced Excel (VLOOKUP to pivot tables)",
    skillId: "documentation",
    fee: 999,
    hours: 3,
    gain: 1,
    upTo: 4,
    pitch: "Every MIS job in Noida asks for it. Nobody knows why.",
  },
  {
    id: "spoken-english",
    name: "Spoken English & interview prep",
    skillId: "communication",
    fee: 1499,
    hours: 4,
    gain: 1,
    upTo: 4,
    pitch: "'Tell me about yourself' in under two minutes, without your 10th marks.",
  },
];

/** Free tutorials on the laptop at home: anything a course teaches, slower, and tiring. */
export const SELF_STUDY = {
  name: "MeTube tutorials",
  /** World Clock hours one sitting takes. */
  hours: 2,
  /** Energy one sitting costs. */
  energy: 20,
  gain: 0.25,
  /** Free videos take a Skill this far. */
  upTo: 3,
} as const;

/** The Skills self-study can teach: the ones the courses teach. */
export const SELF_STUDY_SKILLS: readonly string[] = COURSES.map((c) => c.skillId);

export function courseById(id: string): Course | null {
  return COURSES.find((c) => c.id === id) ?? null;
}

function maxLevelOf(skillId: string): number {
  return skills.find((s) => s.id === skillId)?.maxLevel ?? 10;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The level after studying: `gain` more, capped at `upTo` and the Skill's max; never lower. */
export function studiedLevel(level: number, skillId: string, gain: number, upTo: number): number {
  const cap = Math.min(upTo, maxLevelOf(skillId));
  return Math.max(level, round2(Math.min(cap, level + gain)));
}

/** Whether studying would still teach anything: the Skill is below the cap. */
export function canStillLearn(level: number, skillId: string, upTo: number): boolean {
  return studiedLevel(level, skillId, 1, upTo) > level;
}

/** Whether the Player is at the institute: Laxmi Nagar metro, or Home in Laxmi Nagar. */
export function atInstitute(place: Place, homeAreaId: string): boolean {
  if (place.kind === "station") return place.id === INSTITUTE.stationId;
  if (place.kind === "area") return place.id === INSTITUTE.areaId;
  return place.kind === "home" && homeAreaId === INSTITUTE.areaId;
}

/** Whether the institute is taking batches at `hour` on the World Clock. */
export function instituteOpen(hour: number): boolean {
  return hour >= INSTITUTE.open && hour < INSTITUTE.close;
}
