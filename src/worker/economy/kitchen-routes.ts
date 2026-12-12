import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { addGameMinutes } from "../../shared/clock";
import { cookedId, cookLevel, cookTier, DISHES, dish, PACKS, planCook, TIERS } from "../../shared/cooking";
import { addMood } from "../../shared/economy/family";
import { BAG_LIMIT } from "../../shared/shop";
import { playerItems } from "../db/schema";
import { shopStore } from "../shop/store";
import type { Change } from "./routes";

const CookBody = z.object({ dish: z.enum(DISHES.map((d) => d.id) as [string, ...string[]]) });

/**
 * Cooking at home: in the Player's own kitchen (a 1RK or a flat; a PG has the mess, the basic
 * room only a kettle), from the pantry and packs in the bag. The dish lands in the bag when it
 * is ready, World Clock minutes later; eat it from the Jhola like anything else.
 */
export function kitchenRoutes(change: Change) {
  change("/kitchen/cook", CookBody, async ({ body, state, ctx, now, playerId, db }) => {
    const d = dish((body as z.infer<typeof CookBody>).dish);
    if (!d) return { error: "unknown_dish", status: 404 };
    if (ctx.here.trip || ctx.here.place.kind !== "home") return { error: "not_home", status: 409 };
    if (!state.lease || state.lease.kind === "pg") return { error: "no_kitchen", status: 409 };
    const bag = await shopStore(db).bag(playerId);
    const packs = bag.filter((r) => r.availableAt.getTime() <= now && PACKS[r.itemId]);
    const plan = planCook(d, state.kitchen.pantry, packs);
    if (!plan.ok) return { error: "missing_ingredients", status: 409, extra: { missing: plan.missing } };
    if (bag.length - plan.opened.length + 1 > BAG_LIMIT) return { error: "bag_full", status: 409 };
    const tier = cookTier(cookLevel(state.kitchen.xp), `${playerId}|${now}`);
    const readyAt = addGameMinutes(now, d.minutes);
    const id = crypto.randomUUID();
    const opened = plan.opened;
    return {
      state: {
        ...state,
        kitchen: { pantry: plan.pantry, xp: state.kitchen.xp + d.xp, cooked: state.kitchen.cooked + 1 },
        // A dish that turned out well is its own small joy.
        mood: tier >= 2 ? addMood(state.mood, 1, now) : state.mood,
      },
      require:
        opened.length > 0
          ? sql`(select count(*) from ${playerItems} where ${playerItems.playerId} = ${playerId} and ${inArray(playerItems.id, opened)}) = ${opened.length}`
          : undefined,
      extra: (guard) => [
        ...(opened.length > 0
          ? [
              db
                .delete(playerItems)
                .where(and(eq(playerItems.playerId, playerId), inArray(playerItems.id, opened), guard)),
            ]
          : []),
        db
          .insert(playerItems)
          .select(sql`select ${id}, ${playerId}, ${cookedId(d.id, tier)}, 'kitchen', ${readyAt} where ${guard}`),
      ],
      result: { cooked: { dish: d.id, tier, label: TIERS[tier]?.label, readyAt, minutes: d.minutes } },
    };
  });
}
