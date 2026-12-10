import { companies as allCompanies } from "../companies";
import { roles } from "../roles";
import type { Company, LevelId } from "../schema/companies";
import type { Role } from "../schema/roles";
import { type GameMonth, gameMonthKey, parseGameMonthKey } from "./game-time";
import { pickWeighted, randomInt, seededRandom } from "./random";

/**
 * Job Postings are not stored. In v0.1 each Company opens a fixed number of Postings every
 * game month, generated from its data and the month alone, so everyone sees the same
 * Postings and "posting" one costs no database writes. Only applications are stored.
 */
export const POSTINGS_PER_COMPANY = 4;

/** The one Role Companies hire for in v0.1. */
export const HIRING_ROLE_ID = "software-engineer";

/** Levels Postings are opened at; above Lead you get promoted, not hired (post-v0.1). */
export const POSTING_LEVELS = ["intern", "junior", "mid", "senior", "lead"] as const satisfies readonly LevelId[];
export type PostingLevel = (typeof POSTING_LEVELS)[number];

type LevelRule = {
  /** How often Postings open at this Level, relative to the others. */
  weight: number;
  skillCount: [number, number];
  minSkillLevel: [number, number];
  minTenureMonths: [number, number];
};

const LEVEL_RULES: Record<PostingLevel, LevelRule> = {
  intern: { weight: 2, skillCount: [1, 2], minSkillLevel: [1, 2], minTenureMonths: [0, 0] },
  junior: { weight: 4, skillCount: [2, 3], minSkillLevel: [2, 3], minTenureMonths: [0, 0] },
  mid: { weight: 3, skillCount: [2, 3], minSkillLevel: [3, 5], minTenureMonths: [12, 24] },
  senior: { weight: 2, skillCount: [3, 4], minSkillLevel: [5, 7], minTenureMonths: [36, 60] },
  lead: { weight: 1, skillCount: [3, 4], minSkillLevel: [6, 8], minTenureMonths: [60, 96] },
};

/** One line of HR prose per JD, picked by the seed. */
const BLURBS = [
  "Must thrive in a fast-paced environment (we are understaffed).",
  "Competitive CTC: we compete hard to keep it low.",
  "Freshers with 3+ years of Tenure are encouraged to apply.",
  "Work-life balance: we balance your work across your life.",
  "Immediate joiners preferred. Yesterday joiners even more.",
  "We are a family. Families do not discuss appraisals.",
  "Free snacks on alternate Thursdays, subject to budget approval.",
  "Should be comfortable wearing multiple hats, all of them yours.",
];

export type JdSkill = { skillId: string; minLevel: number };

/** The requirements inside a Job Posting. */
export type Jd = {
  roleId: string;
  level: PostingLevel;
  /** The Company's own title for the Level. */
  title: string;
  skills: JdSkill[];
  minTenureMonths: number;
  /** Yearly CTC in whole rupees, inside the Company's band for the Level. */
  ctc: number;
  blurb: string;
};

export type JobPosting = {
  /** `<companyId>.<YYYY-MM>.<n>`: enough to generate the Posting again. */
  id: string;
  companyId: string;
  /** Game month the Posting is open in, "YYYY-MM". */
  month: string;
  jd: Jd;
};

function roundCtc(ctc: number): number {
  const step = ctc >= 1_000_000 ? 10_000 : 1_000;
  return Math.round(ctc / step) * step;
}

/** The Postings a Company opens in a game month. Same inputs, same Postings. */
export function generatePostings(company: Company, month: GameMonth, role: Role): JobPosting[] {
  const key = gameMonthKey(month);
  const random = seededRandom(`${company.id}:${key}`);
  const postings: JobPosting[] = [];
  for (let n = 0; n < POSTINGS_PER_COMPANY; n++) {
    const level = pickWeighted(random, POSTING_LEVELS, (l) => LEVEL_RULES[l].weight);
    const rule = LEVEL_RULES[level];
    const band = company.levels.find((l) => l.level === level);
    if (!band) throw new Error(`${company.id} has no ${level} Level`);

    const pool = [...role.skills];
    const skills: JdSkill[] = [];
    const count = Math.min(randomInt(random, ...rule.skillCount), pool.length);
    for (let i = 0; i < count; i++) {
      const pick = pickWeighted(random, pool, (s) => s.weight);
      pool.splice(pool.indexOf(pick), 1);
      skills.push({ skillId: pick.skillId, minLevel: randomInt(random, ...rule.minSkillLevel) });
    }
    skills.sort((a, b) => b.minLevel - a.minLevel || a.skillId.localeCompare(b.skillId));

    const ctc = roundCtc(band.ctcMin + random() * (band.ctcMax - band.ctcMin));
    postings.push({
      id: `${company.id}.${key}.${n}`,
      companyId: company.id,
      month: key,
      jd: {
        roleId: role.id,
        level,
        title: band.title,
        skills,
        minTenureMonths: randomInt(random, ...rule.minTenureMonths),
        ctc: Math.min(band.ctcMax, Math.max(band.ctcMin, ctc)),
        blurb: BLURBS[randomInt(random, 0, BLURBS.length - 1)] as string,
      },
    });
  }
  return postings;
}

function hiringRole(): Role {
  const role = roles.find((r) => r.id === HIRING_ROLE_ID);
  if (!role) throw new Error(`Role ${HIRING_ROLE_ID} is missing from data/roles`);
  return role;
}

/** Every open Posting in a game month, Company by Company. */
export function postingsInMonth(month: GameMonth, companyList: Company[] = allCompanies): JobPosting[] {
  const role = hiringRole();
  return companyList.flatMap((company) => generatePostings(company, month, role));
}

/** Generates a Posting again from its id; null if the id names no Posting. */
export function findPosting(id: string, companyList: Company[] = allCompanies): JobPosting | null {
  const [companyId, monthKey, index, ...rest] = id.split(".");
  if (rest.length > 0 || companyId === undefined || monthKey === undefined || index === undefined) return null;
  const company = companyList.find((c) => c.id === companyId);
  const month = parseGameMonthKey(monthKey);
  if (!company || !month || !/^\d+$/.test(index)) return null;
  return generatePostings(company, month, hiringRole())[Number(index)] ?? null;
}
