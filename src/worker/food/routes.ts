import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes } from "../../shared/clock";
import { isDelivered, zwiggyItem } from "../../shared/zwiggy";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { lifeStore } from "../life/store";
import { foodStore } from "./store";

const OrderBody = z.object({ itemId: z.string().min(1).max(64) });

/**
 * Zwiggy on the phone: `GET /food/order` is the latest order and whether it has arrived;
 * `POST /food/order` pays for a dish from the menu (the price comes from the data, never the
 * client) and starts the rider's journey. One order at a time.
 */
export function foodRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/order", async (c) => {
    const now = deps.now();
    const order = await foodStore(deps.db(c.env)).latest(c.get("playerId"));
    return c.json({ order, delivered: order ? isDelivered(order, now) : false, now });
  });

  app.post("/order", async (c) => {
    const body = OrderBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const item = zwiggyItem(body.data.itemId);
    if (!item) return c.json({ error: "unknown_item" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const store = foodStore(db);
    const now = deps.now();
    const last = await store.latest(playerId);
    if (last && !isDelivered(last, now)) return c.json({ error: "order_on_the_way" }, 409);
    if (life.bankBalance < item.price) return c.json({ error: "insufficient_funds", price: item.price }, 402);

    const order = { itemId: item.id, price: item.price, orderedAt: now, deliversAt: addGameMinutes(now, item.minutes) };
    const bankBalance = await store.placePaid(playerId, order, deps.newId());
    if (bankBalance === null) {
      const again = await store.latest(playerId);
      if (again && !isDelivered(again, now)) return c.json({ error: "order_on_the_way" }, 409);
      return c.json({ error: "insufficient_funds", price: item.price }, 402);
    }
    return c.json({ order, delivered: false, now, bankBalance }, 201);
  });

  return app;
}
