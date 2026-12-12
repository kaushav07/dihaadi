import { Hono } from "hono";
import { realToGame } from "../../shared/clock";
import { milestonesOf } from "../../shared/economy/state";
import { ncrMap } from "../../shared/map";
import { shareCard } from "../../shared/passport/card";
import { earnStamps, type PassportFacts, passportPages, stampById } from "../../shared/passport/stamps";
import { festivalsOn } from "../../shared/seasons/festivals";
import { LEVEL_POINTS, levelOf } from "../../shared/social/friends";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import type { Db } from "../db";
import { economyStore } from "../economy/store";
import { lifeStore } from "../life/store";
import { passportStore } from "./store";

const TOP_LEVEL = LEVEL_POINTS.length - 1;

/**
 * The Delhi Passport. `GET /passport` is the book (pages, stamps, dates) and the "My Dilli Life"
 * share card; `POST /passport/check` only says which stamps were just earned, for the toast. Both
 * work the stamps out from what is already stored and write any new ones, with the date, into the
 * economy document.
 */
export function passportRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  /** Gathers the facts and records new stamps. Null without a Life. */
  async function settle(db: Db, playerId: string, now: number) {
    const life = await lifeStore(db).get(playerId);
    if (!life) return null;
    const store = passportStore(db);
    const economy = economyStore(db);
    const [stamps, salaries, points, plans] = await Promise.all([
      collectionStore(db).stamps(playerId),
      store.salaries(playerId),
      store.friendPoints(playerId),
      store.plansDone(playerId),
    ]);
    const t = realToGame(now);
    const facts = (state: Awaited<ReturnType<typeof economy.load>>["state"]): PassportFacts => ({
      stamps,
      plans,
      friendsMaxed: points.filter((p) => levelOf(p) >= TOP_LEVEL).length,
      salaries,
      promotions: milestonesOf(state).promotions,
      haggles: state.bazaar.deals,
      livedMs: now - life.createdAt.getTime(),
      festivalsToday: festivalsOn({ year: t.year, month: t.month, day: t.day }).map((f) => f.festival.id),
      events: new Set(Object.keys(state.moodEvents)),
    });
    // A lost race (another request saved the document first) is retried once on a fresh read.
    for (let attempt = 0; ; attempt++) {
      const { state, rev } = await economy.load(playerId);
      const f = facts(state);
      const { passport, fresh } = earnStamps(state.passport, f, now);
      if (fresh.length === 0) return { life, stamps, facts: f, passport, fresh };
      const saved = await economy.commit(playerId, rev, { ...state, passport }, []);
      if (saved !== null || attempt >= 1)
        return {
          life,
          stamps,
          facts: f,
          passport: saved !== null ? passport : state.passport,
          fresh: saved !== null ? fresh : [],
        };
    }
  }

  const freshView = (ids: string[]) =>
    ids.map((id) => {
      const s = stampById(id);
      return { id, name: s?.name ?? id, page: s?.page ?? "life", art: s?.art ?? 0 };
    });

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const got = await settle(db, playerId, now);
    if (!got) return c.json({ error: "no_life" }, 404);
    const store = passportStore(db);
    const [name, job] = await Promise.all([store.name(playerId), store.job(playerId)]);
    const area = ncrMap.areas.find((a) => a.id === got.life.areaId)?.name ?? got.life.areaId;
    return c.json({
      pages: passportPages(got.passport, got.facts),
      fresh: freshView(got.fresh),
      card: shareCard({
        name,
        area,
        job,
        startedAt: got.life.createdAt.getTime(),
        now,
        placesVisited: got.stamps.places.size + got.stamps.zones.size,
        passport: got.passport,
      }),
    });
  });

  app.post("/check", async (c) => {
    const got = await settle(deps.db(c.env), c.get("playerId"), deps.now());
    if (!got) return c.json({ error: "no_life" }, 404);
    return c.json({ fresh: freshView(got.fresh) });
  });

  return app;
}
