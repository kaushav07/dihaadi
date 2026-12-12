import type { z } from "zod";
import data from "../../../data/social/weekend-plans.json";
import { type planTemplateSchema, weekendPlansSchema } from "../schema/weekend-plans";
import type { FriendId } from "./friend-ids";

/** One weekend outing (see `plans.ts`). */
export type PlanTemplate = z.infer<typeof planTemplateSchema>;

/** Every outing, validated. Throws at load if the data is invalid. */
export const PLAN_TEMPLATES: readonly PlanTemplate[] = weekendPlansSchema.parse(data).plans;

/**
 * Whether a friend is out at `place` for one of their outings: on its weekday and in its window,
 * whether or not the Player said yes (they go anyway; the Player finds them there).
 */
export function onOutingHere(friendId: FriendId, ctx: { place: string; hour: number; weekday: number }): boolean {
  const h = ((ctx.hour % 24) + 24) % 24;
  return PLAN_TEMPLATES.some(
    (p) =>
      p.friend === friendId &&
      p.weekday === ctx.weekday &&
      p.places.includes(ctx.place) &&
      h >= p.hours.from &&
      h < p.hours.to,
  );
}
