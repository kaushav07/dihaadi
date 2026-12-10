import achievementData from "../../data/linkedout/achievements.json";
import slotData from "../../data/linkedout/headline-slots.json";
import templateData from "../../data/linkedout/headline-templates.json";
import {
  type AchievementDef,
  achievementSchema,
  type HeadlineSlots,
  type HeadlineTemplate,
  headlineSlotsSchema,
  headlineTemplateSchema,
} from "./schema/linkedout";

/** Everything in `data/linkedout/`, validated against the schemas. */
export const headlineSlots: HeadlineSlots = headlineSlotsSchema.parse(slotData);
export const headlineTemplates: HeadlineTemplate[] = headlineTemplateSchema.array().parse(templateData);
export const achievements: AchievementDef[] = achievementSchema.array().parse(achievementData);

/** Slot names a template uses, in order of appearance. */
export function templateSlots(template: HeadlineTemplate): string[] {
  return [...template.text.matchAll(/\{([a-z0-9-]+)\}/g)].map((m) => m[1] as string);
}

/** What a Player without a chosen headline shows. */
export const DEFAULT_HEADLINE = "Fresher | Open to opportunities";

/** A chosen headline: a template and one option id per slot it uses. */
export type HeadlineChoice = { templateId: string; values: Record<string, string> };

/** Fills a template. Returns null if the template or any value is unknown, or a slot is missing. */
export function renderHeadline(choice: HeadlineChoice): string | null {
  const template = headlineTemplates.find((t) => t.id === choice.templateId);
  if (!template) return null;
  let missing = false;
  const text = template.text.replace(/\{([a-z0-9-]+)\}/g, (_, slot: string) => {
    const option = headlineSlots[slot]?.find((o) => o.id === choice.values[slot]);
    if (!option) missing = true;
    return option?.label ?? "";
  });
  return missing ? null : text;
}

/**
 * A Player's Tenure. Jobs arrive with the Job feature (#17); until then everyone is a Fresher.
 * Seam: when Jobs exist, take their history here and sum the time per Company.
 */
export type Tenure = { totalDays: number; label: string };

export function computeTenure(): Tenure {
  return { totalDays: 0, label: "Fresher" };
}
