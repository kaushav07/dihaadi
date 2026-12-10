import { realToGame } from "../clock";
import { randomInt, seededRandom } from "../jobs/random";
import type { Urgency, WorkItemTemplate } from "../schema/roles";
import type { Approach } from "../schema/work";
import { skills as allSkills } from "../skills";

export const outcomes = ["great", "ok", "sloppy"] as const;
export type Outcome = (typeof outcomes)[number];

/** Quality at or above this is a great result; at or above OK_QUALITY an ok one; below it is sloppy. */
export const GREAT_QUALITY = 80;
export const OK_QUALITY = 50;

export function outcomeOf(quality: number): Outcome {
  return quality >= GREAT_QUALITY ? "great" : quality >= OK_QUALITY ? "ok" : "sloppy";
}

function maxLevelOf(skillId: string): number {
  return allSkills.find((s) => s.id === skillId)?.maxLevel ?? 10;
}

/** The Skills an approach exercises on this Work Item. */
export function skillsUsed(approach: Approach, template: WorkItemTemplate): string[] {
  return approach.skills === "item" ? template.skills : approach.skills;
}

/**
 * How well the Player's Skills meet what the approach needs, from 0 to 1.2:
 * their average level in the Skills used over the level the approach asks for.
 */
export function competence(approach: Approach, template: WorkItemTemplate, levels: Record<string, number>): number {
  const used = skillsUsed(approach, template);
  const average = used.reduce((sum, id) => sum + (levels[id] ?? 0), 0) / used.length;
  const required = approach.requiredLevel ?? Math.min(8, Math.max(1, template.effort / 2));
  return Math.min(1.2, Math.max(0, average / required));
}

/**
 * Quality from 0 to 100: `base + skillWeight * competence + urgencyBonus +/- variance`.
 * The random part is seeded by the Player and the item, so it cannot be rerolled.
 */
export function workQuality(input: {
  approach: Approach;
  template: WorkItemTemplate;
  levels: Record<string, number>;
  seed: string;
}): number {
  const { approach, template, levels, seed } = input;
  const swing = (seededRandom(`quality:${seed}:${approach.id}`)() * 2 - 1) * approach.variance;
  const raw =
    approach.base +
    approach.skillWeight * competence(approach, template, levels) +
    (approach.urgencyBonus[template.urgency] ?? 0) +
    swing;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/** A satirical line for the result, picked by the seed. */
export function outcomeLine(approach: Approach, outcome: Outcome, seed: string): string {
  const lines = approach.outcomes[outcome];
  return lines[randomInt(seededRandom(`line:${seed}`), 0, lines.length - 1)] ?? lines[0] ?? "";
}

/** How much more a Work Item of this Urgency teaches. */
export const URGENCY_LEARNING: Record<Urgency, number> = { low: 0.6, medium: 1, high: 1.3, critical: 1.6 };

/** Levels gained from a perfect result at level 0 on a medium Work Item. */
export const BASE_SKILL_GAIN = 0.2;

/**
 * Skill XP curve. Levels are numbers, not whole steps, so a Skill creeps up a little each time:
 * `gain = 0.2 * (quality / 100) * urgencyLearning * (1 - level / maxLevel)`, rounded to 0.01.
 * It shrinks as the Skill nears its maxLevel and the level never passes it.
 */
export function skillGain(level: number, maxLevel: number, quality: number, urgency: Urgency): number {
  const room = Math.max(0, 1 - level / maxLevel);
  const gain = BASE_SKILL_GAIN * (quality / 100) * URGENCY_LEARNING[urgency] * room;
  const capped = Math.min(gain, maxLevel - level);
  return Math.max(0, Math.round(capped * 100) / 100);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** New Skill levels after a Work Item, and what each Skill gained. */
export function applySkillGains(
  levels: Record<string, number>,
  used: string[],
  quality: number,
  urgency: Urgency,
): { levels: Record<string, number>; gains: { skillId: string; gain: number; level: number }[] } {
  const next = { ...levels };
  const gains: { skillId: string; gain: number; level: number }[] = [];
  for (const skillId of used) {
    const before = levels[skillId] ?? 0;
    const max = maxLevelOf(skillId);
    const level = Math.min(max, round2(before + skillGain(before, max, quality, urgency)));
    next[skillId] = level;
    gains.push({ skillId, gain: round2(level - before), level });
  }
  return { levels: next, gains };
}

/** Achievement ids a finished Work Item earns, judged by when it was finished (game time). */
export function achievementsEarned(input: { quality: number; urgency: Urgency; completedAt: number }): string[] {
  const { quality, urgency, completedAt } = input;
  const t = realToGame(completedAt);
  const earned: string[] = [];
  if (quality >= OK_QUALITY && t.weekday === 5 && t.hour >= 17) earned.push("shipped-payments-v2");
  if (quality >= OK_QUALITY && urgency === "critical" && t.hour >= 2 && t.hour < 5) earned.push("production-hero");
  if (quality >= 95) earned.push("flawless-delivery");
  return earned;
}
