import { addGameDays } from "../jobs/game-time";
import type { LevelId } from "../schema/companies";

/**
 * After the UPSC final list: the offer of appointment, joining as a probationer, the Foundation
 * Course at LBSNAA Mussoorie (an off-map stretch: no travel in Delhi until it ends) and the first
 * posting at Pay Level 10. The job itself is an ordinary Job at the `civil-services` employer, so
 * pay day, attendance and appraisals work as they do for any Company.
 */

export type Service = "IAS" | "IPS" | "IFS" | "IRS";

/** The employer id (data/government/civil-services.json) and the Role civil servants work in. */
export const CIVIL_EMPLOYER_ID = "civil-services";
export const CIVIL_ROLE_ID = "civil-servant";

/** Game days of the Foundation Course, compressed from fifteen weeks so play can go on. */
export const LBSNAA_DAYS = 5;

/** 7th Pay Commission Level 10: basic ₹56,100, DA 58% (2026), HRA 30% in Delhi (an X city). */
export const PAY_LEVEL_10 = { basic: 56_100, da: 0.58, hra: 0.3 } as const;

/** Yearly CTC at Pay Level 10, rounded to the thousand. */
export function civilCtc(pay: { basic: number; da: number; hra: number } = PAY_LEVEL_10): number {
  return Math.round((pay.basic * (1 + pay.da + pay.hra) * 12) / 1000) * 1000;
}

export const SERVICES: Record<Service, { name: string; next: string; posting: string }> = {
  IAS: {
    name: "Indian Administrative Service",
    next: "district training in the AGMUT cadre",
    posting: "SDM (IAS, AGMUT cadre), Delhi",
  },
  IPS: {
    name: "Indian Police Service",
    next: "SVPNPA Hyderabad for police training",
    posting: "ASP (IPS, AGMUT cadre), Delhi Police",
  },
  IFS: {
    name: "Indian Foreign Service",
    next: "the Sushma Swaraj Institute of Foreign Service",
    posting: "Assistant Secretary (IFS), MEA South Block",
  },
  IRS: {
    name: "Indian Revenue Service",
    next: "NADT Nagpur",
    posting: "Assistant Commissioner of Income Tax (IRS), ITO",
  },
};

export type CivilStage = "offer" | "training" | "posted" | "declined";

export type CivilState = {
  service: Service;
  rank: number;
  year: number;
  stage: CivilStage;
  /** Real ms the Foundation Course ends, once joined. */
  trainingUntil: number | null;
};

/** What the offer of appointment hires into: an ordinary Job offer at the civil-services employer. */
export type CivilOffer = { companyId: string; roleId: string; level: LevelId; title: string; ctc: number };

/** The offer of appointment that comes with an All India Rank. */
export function civilOffer(service: Service, rank: number, year: number): CivilState {
  return { service, rank, year, stage: "offer", trainingUntil: null };
}

export function probationerTitle(service: Service): string {
  return `${service} Officer Trainee, LBSNAA (Pay Level 10)`;
}

export function postedTitle(service: Service): string {
  return `${SERVICES[service].posting} (Pay Level 10)`;
}

/** Joining: off to LBSNAA, with the Job to start. Null unless an offer is waiting. */
export function joinService(civil: CivilState | null, now: number): { civil: CivilState; offer: CivilOffer } | null {
  if (civil?.stage !== "offer") return null;
  return {
    civil: { ...civil, stage: "training", trainingUntil: addGameDays(now, LBSNAA_DAYS) },
    offer: {
      companyId: CIVIL_EMPLOYER_ID,
      roleId: CIVIL_ROLE_ID,
      level: "intern",
      title: probationerTitle(civil.service),
      ctc: civilCtc(),
    },
  };
}

export function declineService(civil: CivilState | null): CivilState | null {
  return civil?.stage === "offer" ? { ...civil, stage: "declined" } : null;
}

/** Away at LBSNAA, Mussoorie: off the Delhi map until the course ends. */
export function atLbsnaa(civil: CivilState | null, now: number): boolean {
  return civil?.stage === "training" && civil.trainingUntil !== null && now < civil.trainingUntil;
}

/** The course over: the first posting, as the Job's new level and title. Null if not yet. */
export function passOut(
  civil: CivilState | null,
  now: number,
): { civil: CivilState; job: { level: LevelId; title: string } } | null {
  if (civil?.stage !== "training" || civil.trainingUntil === null || now < civil.trainingUntil) return null;
  return { civil: { ...civil, stage: "posted" }, job: { level: "junior", title: postedTitle(civil.service) } };
}
