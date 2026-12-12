import approachData from "../../../data/work/approaches.json";
import type { Role } from "../schema/roles";
import { type Approach, approachSchema } from "../schema/work";

/** The ways to tackle a Work Item, from `data/work/approaches.json`. */
export const approaches: Approach[] = approachSchema.array().parse(approachData);

/** The Approaches in a Role's own words (label, hint, outcome lines); the scoring numbers never change. */
export function approachesFor(role: Pick<Role, "approachText"> | undefined): Approach[] {
  const text = role?.approachText;
  if (!text) return approaches;
  return approaches.map((a) => {
    const own = text[a.id];
    return own ? { ...a, label: own.label, hint: own.hint, outcomes: own.outcomes ?? a.outcomes } : a;
  });
}
