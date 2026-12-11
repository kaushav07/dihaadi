import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, realToGame } from "../../shared/clock";
import { eat, type Needs, needsAt } from "../../shared/needs";
import { saleOn } from "../../shared/seasons/festivals";
import { BAG_LIMIT, bagThing, buyLift, isEdible, menuAt, ZEPTOH, zeptohTotal } from "../../shared/shop";
import { dishesEatenAt } from "../../shared/social/collections";
import type { Place } from "../../shared/travel";
import { hourOf, isOpen } from "../../shared/world/hours";
import { outletsFor } from "../../shared/world/outlets";
import { seededRng } from "../../shared/world/random";
import { zonesAt } from "../../shared/world/zones";
import type { SessionDeps } from "../auth/require-player";
import { requirePlayer } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import type { PlayerItemRow } from "../db/schema";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { needsNow } from "./needs-now";
import { type NewBagItem, shopStore } from "./store";

const BuyBody = z.object({
  shop: z.string().min(3).max(80),
  itemId: z.string().min(1).max(64),
  /** Eat or drink it here (default), or take it away in the bag. Goods always go in the bag. */
  eat: z.boolean().default(true),
});

const EatBody = z.object({ itemId: z.string().min(1).max(80) });

const ZeptohBody = z.object({
  basket: z
    .array(z.object({ itemId: z.string().min(1).max(64), qty: z.number().int().min(1).max(ZEPTOH.maxItems) }))
    .min(1)
    .max(ZEPTOH.maxItems),
});

/** A bag row as the API returns it. */
export type BagItemView = {
  id: string;
  itemId: string;
  name: string;
  emoji: string;
  kind: string;
  source: string;
  availableAt: number;
};

function bagView(rows: PlayerItemRow[]): BagItemView[] {
  return rows.flatMap((row) => {
    const thing = bagThing(row.itemId);
    if (!thing) return [];
    return [
      {
        id: row.id,
        itemId: row.itemId,
        name: thing.name,
        emoji: thing.emoji,
        kind: thing.kind,
        source: row.source,
        availableAt: row.availableAt.getTime(),
      },
    ];
  });
}

/** The street a Place opens onto: Home is the Player's own Area. */
function streetOf(place: Place, areaId: string) {
  return place.kind === "home" ? { kind: "area" as const, id: areaId } : place;
}

/**
 * Buying and eating. `GET /shop` is the Player's needs and bag; `POST /shop/buy` pays at a counter
 * the Player is standing at (the server checks the shop is in their street, and open);
 * `POST /shop/eat` eats from the bag; `POST /shop/zeptoh` orders groceries to the door.
 * Prices always come from the catalog, never the client.
 */
export function shopRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const [needs, rows] = await Promise.all([needsNow(db, playerId, now), shopStore(db).bag(playerId)]);
    return c.json({ needs, bag: bagView(rows), now });
  });

  app.post("/buy", async (c) => {
    const body = BuyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const street = streetOf(here.place, life.areaId);
    const menu = menuAt(body.data.shop, {
      outlets: outletsFor(street),
      atHub: here.place.kind === "hub",
      malls: zonesAt(street)
        .filter((z) => z.kind === "mall")
        .map((z) => z.id),
      sale: saleOn(realToGame(now)),
    });
    if (!menu) return c.json({ error: "no_such_shop" }, 404);
    if (menu.kind && !isOpen(menu.kind, hourOf(realToGame(now)))) return c.json({ error: "closed" }, 409);
    const item = menu.items.find((i) => i.id === body.data.itemId);
    if (!item) return c.json({ error: "not_on_menu" }, 400);
    if (life.bankBalance < item.price) return c.json({ error: "insufficient_funds", price: item.price }, 402);

    const store = shopStore(db);
    // A show (a movie, a game card) is had there and then; it never goes in the bag.
    if ((body.data.eat || item.kind === "show") && isEdible(item)) {
      const needs = eat(await needsNow(db, playerId, now), item);
      const bankBalance = await store.buyAndEat(playerId, item.price, needs, now);
      if (bankBalance === null) return c.json({ error: "insufficient_funds", price: item.price }, 402);
      // Eating a famous dish at its famous place ticks it on the "Dilli ka Khana" checklist.
      const dishes = dishesEatenAt(body.data.shop, street.id).map((d) => ({ kind: "dish" as const, id: d.id }));
      const ticked = (await collectionStore(db).stamp(playerId, dishes, now)).map((s) => s.id);
      return c.json({ item, ate: true, needs, bankBalance, now, ticked }, 201);
    }
    // Something new to wear lifts the mood a little: a few points of Energy, there and then.
    const lift = buyLift(item);
    const needs = lift > 0 ? eat(await needsNow(db, playerId, now), { bhookh: 0, energy: lift }) : undefined;
    const bankBalance = await store.buyToBag(
      playerId,
      item.price,
      [{ id: deps.newId(), itemId: item.id, source: body.data.shop, availableAt: now }],
      BAG_LIMIT,
      needs ? { needs, now } : undefined,
    );
    if (bankBalance === null) return refused((await lifeStore(db).get(playerId))?.bankBalance ?? 0, item.price);
    return c.json({ item, ate: false, bankBalance, now, ...(needs ? { needs } : {}) }, 201);
  });

  app.post("/eat", async (c) => {
    const body = EatBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const thing = bagThing(body.data.itemId);
    if (!thing) return c.json({ error: "unknown_item" }, 400);
    if (!isEdible(thing)) return c.json({ error: "not_edible" }, 400);
    const playerId = c.get("playerId");
    const store = shopStore(deps.db(c.env));
    const now = deps.now();
    const row = await store.usable(playerId, body.data.itemId, now);
    if (!row) return c.json({ error: "not_in_bag" }, 404);
    const needs: Needs = eat(await needsNow(deps.db(c.env), playerId, now), thing);
    if (!(await store.eatFromBag(playerId, row.id, needs, now))) return c.json({ error: "not_in_bag" }, 404);
    return c.json({ item: { id: body.data.itemId, ...thing }, needs, now });
  });

  app.post("/zeptoh", async (c) => {
    const body = ZeptohBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const basket = body.data.basket;
    const count = basket.reduce((n, line) => n + line.qty, 0);
    if (count > ZEPTOH.maxItems) return c.json({ error: "basket_too_big" }, 400);
    const total = zeptohTotal(basket);
    if (total === null) return c.json({ error: "not_on_zeptoh" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    if (life.bankBalance < total) return c.json({ error: "insufficient_funds", price: total }, 402);
    const now = deps.now();
    // "10 minutes", give or take the lift.
    const minutes = ZEPTOH.minutes + seededRng(`zeptoh:${playerId}:${now}`).int(0, 4);
    const arrivesAt = addGameMinutes(now, minutes);
    const items: NewBagItem[] = basket.flatMap((line) =>
      Array.from({ length: line.qty }, () => ({
        id: deps.newId(),
        itemId: line.itemId,
        source: "zeptoh",
        availableAt: arrivesAt,
      })),
    );
    const bankBalance = await shopStore(db).buyToBag(playerId, total, items, BAG_LIMIT);
    if (bankBalance === null) return refused((await lifeStore(db).get(playerId))?.bankBalance ?? 0, total);
    return c.json({ total, arrivesAt, minutes, bankBalance, now }, 201);
  });

  /** Why a bag purchase wrote nothing: short of money, or the bag is full. */
  function refused(balance: number, price: number) {
    return balance < price
      ? Response.json({ error: "insufficient_funds", price }, { status: 402 })
      : Response.json({ error: "bag_full", limit: BAG_LIMIT }, { status: 409 });
  }

  return app;
}
