import { skills } from "../skills";
import { addGameDays } from "./game-time";
import type { Jd } from "./postings";
import { randomInt, seededRandom } from "./random";

/** Game days from applying to the ATS deciding (ADR 0001: it decides when no HR Player acts in time). */
export const ATS_DELAY_GAME_DAYS = 3;
/** Game days an Offer stays open before it expires. */
export const OFFER_VALID_GAME_DAYS = 7;
/** Chance a CV that meets every requirement is still rejected for its keywords. */
export const KEYWORD_REJECTION_CHANCE = 0.1;

/** What the ATS reads from a CV. */
export type Cv = { skills: Record<string, number>; tenureMonths: number };

export type AtsCheck =
  | { kind: "skill"; skillId: string; name: string; have: number; need: number }
  | {
      kind: "tenure";
      name: "Tenure";
      have: number;
      need: number;
    };

export type AtsDecision = {
  outcome: "offered" | "rejected";
  /** 0-100: 70 points for Skills, 30 for Tenure, each in proportion to how much of the JD is met. */
  score: number;
  checks: AtsCheck[];
  reason: string;
};

const SHORTFALL_JOKES = [
  "Tip from the ATS: paste 'Kubernetes' in white font at the bottom.",
  "The ATS also noticed your CV is not in Comic Sans and is willing to overlook it.",
  "Consider adding 'Synergy' four more times.",
  "Your CV has been added to our talent pool. The pool is drained every month.",
  "We will keep your CV on file. The file is a shredder.",
];

const KEYWORD_REJECTIONS = [
  "You meet every requirement, but your keyword density is 0.3% below the threshold. 'Rockstar' appears zero times.",
  "Qualified, but the ATS could not parse your name. Please be called something with fewer letters.",
  "Qualified, but your CV is 2 pages and the ATS reads exactly 1.",
];

const OFFERED = "Congratulations: a machine has found you employable. Accept before it changes its mind.";

/** Whether a CV meets every requirement of a JD (the ATS may still reject it for keywords). */
export function meetsJd(cv: Cv, jd: Jd): boolean {
  return cv.tenureMonths >= jd.minTenureMonths && jd.skills.every((s) => (cv.skills[s.skillId] ?? 0) >= s.minLevel);
}

/**
 * How far a CV is from a JD: skill levels short, plus a level for each year of tenure short.
 * 0 when the CV meets it, so a one-level near miss sorts ahead of a lead role years away.
 */
export function jdGap(cv: Cv, jd: Jd): number {
  const skillsShort = jd.skills.reduce((sum, s) => sum + Math.max(0, s.minLevel - (cv.skills[s.skillId] ?? 0)), 0);
  return skillsShort + Math.max(0, jd.minTenureMonths - cv.tenureMonths) / 12;
}

/** When the ATS decides an application made at `appliedAt`. */
export function atsDecidesAt(appliedAt: number): number {
  return addGameDays(appliedAt, ATS_DELAY_GAME_DAYS);
}

/** When an Offer made at `offeredAt` expires. */
export function offerExpiresAt(offeredAt: number): number {
  return addGameDays(offeredAt, OFFER_VALID_GAME_DAYS);
}

function skillName(id: string): string {
  return skills.find((s) => s.id === id)?.name ?? id;
}

/**
 * The ATS: matches a CV against a JD. Pure, so the same CV, JD and seed always get the same
 * decision. A CV short of any requirement is rejected; one that meets them all is offered,
 * except for an occasional keyword rejection, because it is an ATS.
 */
export function atsDecision(cv: Cv, jd: Jd, seed: string): AtsDecision {
  const random = seededRandom(`ats:${seed}`);
  const checks: AtsCheck[] = [
    ...jd.skills.map(
      (s): AtsCheck => ({
        kind: "skill",
        skillId: s.skillId,
        name: skillName(s.skillId),
        have: cv.skills[s.skillId] ?? 0,
        need: s.minLevel,
      }),
    ),
    { kind: "tenure", name: "Tenure", have: cv.tenureMonths, need: jd.minTenureMonths },
  ];
  const part = (c: AtsCheck) => (c.need <= 0 ? 1 : Math.min(c.have / c.need, 1));
  const skillChecks = checks.filter((c) => c.kind === "skill");
  const skillPart =
    skillChecks.length === 0 ? 1 : skillChecks.reduce((sum, c) => sum + part(c), 0) / skillChecks.length;
  const tenurePart = part(checks[checks.length - 1] as AtsCheck);
  const score = Math.round(70 * skillPart + 30 * tenurePart);

  const short = checks.filter((c) => c.have < c.need);
  if (short.length > 0) {
    const list = short
      .map((c) => (c.kind === "tenure" ? `Tenure ${c.have} of ${c.need} months` : `${c.name} ${c.have} of ${c.need}`))
      .join(", ");
    const joke = SHORTFALL_JOKES[randomInt(random, 0, SHORTFALL_JOKES.length - 1)];
    return { outcome: "rejected", score, checks, reason: `Score ${score}/100. Short on: ${list}. ${joke}` };
  }
  if (random() < KEYWORD_REJECTION_CHANCE) {
    const why = KEYWORD_REJECTIONS[randomInt(random, 0, KEYWORD_REJECTIONS.length - 1)];
    return { outcome: "rejected", score, checks, reason: `Score ${score}/100. ${why}` };
  }
  return { outcome: "offered", score, checks, reason: `Score ${score}/100. ${OFFERED}` };
}
