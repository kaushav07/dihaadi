import type { CollegeTier, Degree } from "./schema/backgrounds";
import type { Area } from "./schema/map";

/** Every Life starts in a single cramped room. */
export type HomeKind = "single-room";

/** A Life as it is first created, before the database adds the Player. */
export type NewLife = {
  degreeId: string;
  collegeTierId: string;
  cityId: string;
  areaId: string;
  homeKind: HomeKind;
  /** Whole rupees. */
  bankBalance: number;
  /** Skill levels keyed by Skill id. */
  skills: Record<string, number>;
  createdAt: Date;
};

/** The phrase a Player must type to erase their Life and start over. */
export const START_OVER_PHRASE = "mujhe naukri nahi chahiye";

/**
 * The Life a Player begins with: the degree's Skills raised by the college tier,
 * the degree's savings plus the tier's, and a single room in the chosen area.
 */
export function startLife(background: { degree: Degree; collegeTier: CollegeTier }, area: Area, now: Date): NewLife {
  const { degree, collegeTier } = background;
  const skills = Object.fromEntries(
    Object.entries(degree.skills).map(([id, level]) => [id, level + collegeTier.skillBonus]),
  );
  return {
    degreeId: degree.id,
    collegeTierId: collegeTier.id,
    cityId: area.cityId,
    areaId: area.id,
    homeKind: "single-room",
    bankBalance: degree.bankBalance + collegeTier.bankBonus,
    skills,
    createdAt: now,
  };
}
