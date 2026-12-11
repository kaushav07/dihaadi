import { Hono } from "hono";
import { CHAPTERS, chapterClaimId, currentChapter, goalMet, goalProgress } from "../../shared/social/story";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import { storyFacts } from "./facts";

/**
 * The main story. `GET /story` is every chapter (done or not), the current one with its goal
 * progress, and the facts it is gated on; `POST /story/claim` finishes the current chapter once
 * its goal is met and pays its reward, once.
 */
export function storyRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  const doneChapters = (claims: Set<string>) =>
    new Set(CHAPTERS.filter((c) => claims.has(chapterClaimId(c.n))).map((c) => c.n));

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const [facts, claims] = await Promise.all([storyFacts(db, playerId), collectionStore(db).claims(playerId)]);
    const done = doneChapters(claims);
    const current = currentChapter(done);
    return c.json({
      chapters: CHAPTERS.map((ch) => ({ n: ch.n, title: ch.title, where: ch.where, done: done.has(ch.n) })),
      current: current && {
        ...current,
        progress: goalProgress(current.goal, facts),
        met: goalMet(current.goal, facts),
      },
      facts,
    });
  });

  app.post("/claim", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const store = collectionStore(db);
    const [facts, claims] = await Promise.all([storyFacts(db, playerId), store.claims(playerId)]);
    const current = currentChapter(doneChapters(claims));
    if (!current) return c.json({ error: "story_over" }, 409);
    if (!goalMet(current.goal, facts)) return c.json({ error: "not_yet" }, 409);
    const bankBalance = await store.claimPaid(playerId, chapterClaimId(current.n), current.reward, deps.now());
    if (bankBalance === null) return c.json({ error: "already_claimed" }, 409);
    return c.json({ chapter: current.n, reward: current.reward, outro: current.outro, bankBalance });
  });

  return app;
}
