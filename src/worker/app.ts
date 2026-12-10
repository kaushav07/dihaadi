import { Hono } from "hono";

export const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", async (c) => {
  const db = await c.env.DB.prepare("select 1 as ok").first<{ ok: number }>();
  const presence = await c.env.PRESENCE.getByName("health").ping();
  return c.json({ ok: true, db: db?.ok === 1, presence: presence === "pong" });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
