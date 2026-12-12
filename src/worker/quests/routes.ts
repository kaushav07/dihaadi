import { Hono } from "hono";
import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { actCounts, checkProof, inSeason, inWindow, questDayKey } from "../../shared/quests/engine";
import { questById } from "../../shared/quests/quests";
import { festivalsOn } from "../../shared/seasons/festivals";
import { placeKey } from "../../shared/travel";
import { hourOf } from "../../shared/world/hours";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { questStore } from "./store";

const ProofBody = z.object({
  /** Mini-game score, 0 to 100. */
  score: z.number().min(0).max(100).optional(),
  /** How many times the Player did the act. */
  count: z.number().int().min(0).max(100).optional(),
  /** Which option the Player picked. */
  choice: z.number().int().min(0).max(10).optional(),
});

const ActBody = z.object({ act: z.enum(["pet", "feed", "shoo"]), animal: z.string().min(1).max(20) });

/**
 * Side quests, once per quest per game day: `GET /quests` is today's state, `POST /quests/:id/accept`
 * takes one on where its giver stands and while they are around, `POST /quests/:id/complete` checks
 * the Player did the objective and pays the reward in the same atomic batch that marks it done.
 */
export function questRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const t = realToGame(now);
    const day = questDayKey(t);
    const quests = await questStore(db).today(playerId, day);
    return c.json({ day, hour: hourOf(t), now, quests });
  });

  app.post("/:id/accept", async (c) => {
    const quest = questById(c.req.param("id"));
    if (!quest) return c.json({ error: "unknown_quest" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const at = here.place.kind === "home" ? `area:${life.areaId}` : placeKey(here.place);
    if (at !== quest.place) return c.json({ error: "not_here" }, 409);
    const t = realToGame(now);
    if (!inWindow(quest.hours, hourOf(t))) return c.json({ error: "wrong_hour" }, 409);
    const festivals = festivalsOn(t).map((f) => f.festival.id);
    if (!inSeason(quest, festivals, t.month)) return c.json({ error: "not_today" }, 409);
    const day = questDayKey(t);
    const store = questStore(db);
    if (!(await store.accept(playerId, quest.id, day, now))) {
      const existing = await store.get(playerId, quest.id, day);
      return c.json({ error: existing?.status === "done" ? "already_done" : "already_accepted" }, 409);
    }
    return c.json({ questId: quest.id, status: "accepted", day }, 201);
  });

  /** One act towards an act objective (pet a cat, feed a dog), kept on the server so a reload loses nothing. */
  app.post("/:id/act", async (c) => {
    const quest = questById(c.req.param("id"));
    if (!quest) return c.json({ error: "unknown_quest" }, 404);
    const body = ActBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    if (quest.objective.kind !== "act" || !actCounts(quest.objective, body.data.act, body.data.animal))
      return c.json({ error: "wrong_act" }, 409);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    if ((await locationStore(db).get(playerId, now)).trip) return c.json({ error: "in_transit" }, 409);
    const day = questDayKey(realToGame(now));
    const progress = await questStore(db).addProgress(playerId, quest.id, day, quest.objective.count);
    if (progress === null) return c.json({ error: "not_accepted" }, 409);
    return c.json({ questId: quest.id, progress, count: quest.objective.count });
  });

  app.post("/:id/complete", async (c) => {
    const quest = questById(c.req.param("id"));
    if (!quest) return c.json({ error: "unknown_quest" }, 404);
    const proof = ProofBody.safeParse((await c.req.json().catch(() => ({}))) ?? {});
    if (!proof.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const day = questDayKey(realToGame(now));
    const store = questStore(db);
    const state = await store.get(playerId, quest.id, day);
    if (!state) return c.json({ error: "not_accepted" }, 409);
    if (state.status === "done") return c.json({ error: "already_done" }, 409);

    const at = here.place.kind === "home" ? `area:${life.areaId}` : placeKey(here.place);
    // Act objectives count what the server has seen, not what the client says.
    const shown = quest.objective.kind === "act" ? { ...proof.data, count: state.progress } : proof.data;
    const failed = checkProof(quest.objective, shown, at);
    if (failed) return c.json({ error: failed }, failed === "bad_proof" ? 400 : 409);

    const bankBalance = await store.completePaid(playerId, quest.id, day, now, quest.reward.money);
    // Null means a simultaneous request got there first and was paid; this one changed nothing.
    if (bankBalance === null) return c.json({ error: "already_done" }, 409);
    return c.json({
      questId: quest.id,
      status: "done",
      reward: quest.reward.money,
      line: quest.reward.line ?? null,
      bankBalance,
    });
  });

  return app;
}
