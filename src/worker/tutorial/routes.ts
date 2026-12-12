import { Hono } from "hono";
import { z } from "zod";
import { REAL_DAY_MS } from "../../shared/clock";
import type { EconomyState } from "../../shared/economy/state";
import { isTutorialStep, passStep, skipTutorial, TUTORIAL_DONE, type Tutorial } from "../../shared/tutorial";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import { economyStore } from "../economy/store";
import { lifeStore } from "../life/store";

const StepBody = z.object({ step: z.string().min(1).max(40) });

/**
 * A Life older than this whose tutorial never began (its economy document was only made now) is
 * an experienced Player: the tutorial counts as done rather than starting on them.
 */
const OLD_LIFE_MS = REAL_DAY_MS;
const isUnstarted = (t: Tutorial) => !t.done && t.step === 0;

/**
 * The first-day tutorial's progress, kept in the economy document so a reload carries on.
 * `GET /tutorial` reads it; `POST /tutorial/step` passes the step showing; `POST /tutorial/skip`
 * ends it. A new Life starts it; an older Life has it done.
 */
export function tutorialRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  /** Applies `change` to the tutorial, retrying once on a lost race. Null without a Life. */
  async function update(db: Db, playerId: string, change: (t: Tutorial) => Tutorial): Promise<Tutorial | null> {
    const life = await lifeStore(db).get(playerId);
    if (!life) return null;
    const economy = economyStore(db);
    const old = deps.now() - life.createdAt.getTime() > OLD_LIFE_MS;
    for (let attempt = 0; ; attempt++) {
      const { state, rev } = await economy.load(playerId);
      const next = change(old && isUnstarted(state.tutorial) ? TUTORIAL_DONE : state.tutorial);
      if (next === state.tutorial) return next;
      const saved: EconomyState = { ...state, tutorial: next };
      if ((await economy.commit(playerId, rev, saved, [])) !== null) return next;
      if (attempt >= 1) return state.tutorial;
    }
  }

  app.get("/", async (c) => {
    const tutorial = await update(deps.db(c.env), c.get("playerId"), (t) => t);
    return tutorial ? c.json({ tutorial }) : c.json({ error: "no_life" }, 404);
  });

  app.post("/step", async (c) => {
    const body = StepBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const step = body.data.step;
    if (!isTutorialStep(step)) return c.json({ error: "unknown_step" }, 404);
    const tutorial = await update(deps.db(c.env), c.get("playerId"), (t) => passStep(t, step));
    return tutorial ? c.json({ tutorial }) : c.json({ error: "no_life" }, 404);
  });

  app.post("/skip", async (c) => {
    const tutorial = await update(deps.db(c.env), c.get("playerId"), skipTutorial);
    return tutorial ? c.json({ tutorial }) : c.json({ error: "no_life" }, 404);
  });

  return app;
}
