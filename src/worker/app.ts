import { Hono } from "hono";
import { type AuthDeps, authRoutes } from "./auth/routes";
import { lifeRoutes } from "./life/routes";

/** What the API needs from the outside world, injected so tests can fake it. */
export type Deps = AuthDeps & {
  presence: (location: string) => { ping(): Promise<string> };
};

export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Env }>().basePath("/api");

  app.get("/health", async (c) => {
    const db = await c.env.DB.prepare("select 1 as ok").first<{ ok: number }>();
    const presence = await deps.presence("health").ping();
    return c.json({ ok: true, db: db?.ok === 1, presence: presence === "pong" });
  });

  app.route("/auth", authRoutes(deps));
  app.route("/life", lifeRoutes(deps));

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
