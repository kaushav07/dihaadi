import achievementData from "../../data/linkedout/achievements.json";
import dmSlotData from "../../data/linkedout/dm-slots.json";
import dmTemplateData from "../../data/linkedout/dm-templates.json";
import slotData from "../../data/linkedout/headline-slots.json";
import templateData from "../../data/linkedout/headline-templates.json";
import postData from "../../data/linkedout/posts.json";
import reactionData from "../../data/linkedout/reactions.json";
import { gameDaysBetween } from "./jobs/game-time";
import {
  type AchievementDef,
  achievementSchema,
  type DmTemplate,
  dmTemplateSchema,
  type HeadlineSlots,
  type HeadlineTemplate,
  headlineSlotsSchema,
  headlineTemplateSchema,
  type PostTemplate,
  postTemplateSchema,
  type ReactionDef,
  reactionSchema,
} from "./schema/linkedout";

/** Everything in `data/linkedout/`, validated against the schemas. */
export const headlineSlots: HeadlineSlots = headlineSlotsSchema.parse(slotData);
export const headlineTemplates: HeadlineTemplate[] = headlineTemplateSchema.array().parse(templateData);
export const dmSlots: HeadlineSlots = headlineSlotsSchema.parse(dmSlotData);
export const dmTemplates: DmTemplate[] = dmTemplateSchema.array().parse(dmTemplateData);
export const postTemplates: PostTemplate[] = postTemplateSchema.array().parse(postData);
export const reactions: ReactionDef[] = reactionSchema.array().parse(reactionData);
export const achievements: AchievementDef[] = achievementSchema.array().parse(achievementData);

/** Slot names a template uses, in order of appearance. */
export function templateSlots(template: { text: string }): string[] {
  return [...template.text.matchAll(/\{([a-z0-9-]+)\}/g)].map((m) => m[1] as string);
}

/** What a Player without a chosen headline shows. */
export const DEFAULT_HEADLINE = "Fresher | Open to opportunities";

/** The headline a Player who never chose one shows: the Job's title once they have one. */
export function defaultHeadline(job: { title: string; companyName: string } | null): string {
  return job ? `${job.title} @ ${job.companyName}` : DEFAULT_HEADLINE;
}

/** A chosen headline or Post: a template and one option id per slot it uses. */
export type HeadlineChoice = { templateId: string; values: Record<string, string> };

/** Fills a template. Returns null if the template or any value is unknown, or a slot is missing. */
function fill(templates: { id: string; text: string }[], choice: HeadlineChoice): string | null {
  const template = templates.find((t) => t.id === choice.templateId);
  if (!template) return null;
  let missing = false;
  const text = template.text.replace(/\{([a-z0-9-]+)\}/g, (_, slot: string) => {
    const option = headlineSlots[slot]?.find((o) => o.id === choice.values[slot]);
    if (!option) missing = true;
    return option?.label ?? "";
  });
  return missing ? null : text;
}

export function renderHeadline(choice: HeadlineChoice): string | null {
  return fill(headlineTemplates, choice);
}

/** The text of a Post, or null if its template or any value is unknown. */
export function renderPost(choice: HeadlineChoice): string | null {
  return fill(postTemplates, choice);
}

/** One stretch in a Job; `endedAt` is null for the current Job. Real timestamps. */
export type Stint = { companyId: string; startedAt: number; endedAt: number | null };

/** A Player's Tenure: game days in Jobs, in total and per Company. */
export type Tenure = { totalDays: number; months: number; label: string; byCompany: Record<string, number> };

/** Whole game months in a number of game days (a game year is 365 days, 12 months). */
export function tenureMonths(days: number): number {
  return Math.floor((days * 12) / 365);
}

function tenureLabel(days: number): string {
  const months = tenureMonths(days);
  if (months === 0) return `${days} ${days === 1 ? "day" : "days"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years > 0 ? `${years} yr` : "", rest > 0 ? `${rest} mo` : ""].filter(Boolean).join(" ");
}

/**
 * Tenure from Job history and the current Job, worked out on the World Clock at `now`
 * (nothing is stored per day). A Player who has never had a Job is a Fresher.
 */
export function computeTenure(stints: Stint[], now: number): Tenure {
  const byCompany: Record<string, number> = {};
  let totalDays = 0;
  for (const s of stints) {
    const days = gameDaysBetween(s.startedAt, s.endedAt ?? now);
    byCompany[s.companyId] = (byCompany[s.companyId] ?? 0) + days;
    totalDays += days;
  }
  const label = stints.length === 0 ? "Fresher" : tenureLabel(totalDays);
  return { totalDays, months: tenureMonths(totalDays), label, byCompany };
}

/** A chosen direct message: a template and one option id per slot it uses. */
export type DmChoice = { templateId: string; values: Record<string, string> };

/** Slot names a DM template uses, in order of appearance. */
export function dmTemplateSlots(template: DmTemplate): string[] {
  return [...template.text.matchAll(/\{([a-z0-9-]+)\}/g)].map((m) => m[1] as string);
}

/** Fills a DM template. Null if the template or any value is unknown, or a slot is missing. */
export function renderDm(choice: DmChoice): string | null {
  const template = dmTemplates.find((t) => t.id === choice.templateId);
  if (!template) return null;
  let missing = false;
  const text = template.text.replace(/\{([a-z0-9-]+)\}/g, (_, slot: string) => {
    const option = dmSlots[slot]?.find((o) => o.id === choice.values[slot]);
    if (!option) missing = true;
    return option?.label ?? "";
  });
  return missing ? null : text;
}
