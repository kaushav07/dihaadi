import { Hono } from "hono";
import {
  CHAPTERS,
  chapterClaimId,
  currentChapter,
  goalMet,
  goalProgress,
  type StoryHome,
  tellChapter,
} from "../../shared/social/story";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import { storyFacts, storyHome } from "./facts";

/** Before a Life exists (or if it cannot be read): a plain room, words still read well. */
const NO_HOME: StoryHome = { kind: "single-room", areaName: "Dilli", rent: 9_000 };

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
    const [facts, claims, home] = await Promise.all([
      storyFacts(db, playerId),
      collectionStore(db).claims(playerId),
      storyHome(db, playerId),
    ]);
    const done = doneChapters(claims);
    const current = currentChapter(done);
    // The story's words follow where the Player really lives and what they pay.
    const told = (ch: (typeof CHAPTERS)[number]) => tellChapter(ch, home ?? NO_HOME);
    return c.json({
      chapters: CHAPTERS.map(told).map((ch) => ({ n: ch.n, title: ch.title, where: ch.where, done: done.has(ch.n) })),
      current: current && {
        ...told(current),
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
    const [facts, claims, home] = await Promise.all([
      storyFacts(db, playerId),
      store.claims(playerId),
      storyHome(db, playerId),
    ]);
    const next = currentChapter(doneChapters(claims));
    const current = next && tellChapter(next, home ?? NO_HOME);
    if (!current) return c.json({ error: "story_over" }, 409);
    if (!goalMet(current.goal, facts)) return c.json({ error: "not_yet" }, 409);
    const bankBalance = await store.claimPaid(playerId, chapterClaimId(current.n), current.reward, deps.now());
    if (bankBalance === null) return c.json({ error: "already_claimed" }, 409);
    return c.json({ chapter: current.n, reward: current.reward, outro: current.outro, bankBalance });
  });

  return app;
}
