import { Hono } from "hono";
import { z } from "zod";
import { type GameTime, realToGame } from "../../shared/clock";
import { addMood, moodAt } from "../../shared/economy/family";
import { eat, gameMinutesBetween, needsAt } from "../../shared/needs";
import {
  ACTION_NEEDS,
  ACTION_POINTS,
  canAct,
  FRIEND_ACTIONS,
  FRIENDS,
  type FriendAction,
  type FriendId,
  friendById,
  friendIsHere,
  friendLine,
  LEVEL_NAMES,
  levelOf,
  type MeetContext,
  toNextLevel,
  weekKeyOf,
} from "../../shared/social/friends";
import { friendInbox } from "../../shared/social/inbox";
import {
  LOAN_AMOUNT,
  LOAN_FRIEND,
  LOAN_RETURN,
  loanExcuse,
  loanOffered,
  reminderOutcome,
} from "../../shared/social/loan";
import {
  BAIL_POINTS,
  billTotal,
  checkPlanAttendance,
  dayKeyOf,
  outingShare,
  type PlanStatus,
  planById,
  planOpen,
  plansFor,
  SKIP_REPLY,
  skipPenalty,
} from "../../shared/social/plans";
import { NO_HOME, tellLine } from "../../shared/social/story";
import { placeKey } from "../../shared/travel";
import { hourOf } from "../../shared/world/hours";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import { economyStore } from "../economy/store";
import { syncEconomy } from "../economy/sync";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { needsNow } from "../shop/needs-now";
import { shopStore } from "../shop/store";
import { storyHome } from "../story/facts";
import { type FriendshipState, friendStore } from "./store";

const Action = z.enum(FRIEND_ACTIONS);

/** Where the Player is, as the friends see it, or why they are nowhere. */
async function whereNow(db: Db, playerId: string, now: number) {
  const life = await lifeStore(db).get(playerId);
  if (!life) return { error: "no_life" as const };
  const here = await locationStore(db).get(playerId, now);
  if (here.trip) return { error: "in_transit" as const };
  const t = realToGame(now);
  const place = here.place.kind === "home" ? "home" : placeKey(here.place);
  const ctx: MeetContext = { place, homeAreaId: life.areaId, hour: hourOf(t), weekday: t.weekday };
  // Plans and stamps name the Player's own Area for Home.
  const at = here.place.kind === "home" ? `area:${life.areaId}` : place;
  return { life, ctx, at, t };
}

function pointsOf(rows: FriendshipState[]): Partial<Record<FriendId, number>> {
  return Object.fromEntries(rows.map((r) => [r.friendId, r.points]));
}

function levelsOf(rows: FriendshipState[]): Partial<Record<FriendId, number>> {
  return Object.fromEntries(rows.map((r) => [r.friendId, levelOf(r.points)]));
}

function today(t: GameTime) {
  return { dayKey: dayKeyOf(t), weekKey: weekKeyOf(t) };
}

/**
 * Friends. `GET /friends` is every Friendship, who is around, this weekend's plans, the loan and
 * the friends' phone messages. `POST /friends/:id/:action` chats, has chai, eats or helps (the
 * friend must be where the Player is). Plans are accepted, then kept by being there; the loan is
 * lent or refused, then chased with reminders.
 */
export function friendRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const where = await whereNow(db, playerId, now);
    const t = realToGame(now);
    const store = friendStore(db);
    let [rows, loan, home] = await Promise.all([
      store.friendships(playerId),
      store.loan(playerId),
      storyHome(db, playerId).then((h) => h ?? NO_HOME),
    ]);
    // A plan said yes to whose window closed without turning up is a no-show: it costs the friend's trust.
    for (const id of await store.acceptedPlans(playerId)) {
      const missed = planById(id);
      if (missed && !planOpen(missed, { ...t, hour: hourOf(t) }))
        if (await store.skipPlan(playerId, id, missed.friend, "accepted", BAIL_POINTS, now))
          rows = await store.friendships(playerId);
    }
    const plans = plansFor(t, levelsOf(rows));
    const planStates = await store.plans(
      playerId,
      plans.map((p) => p.planId),
    );
    const statusOf = (id: string): PlanStatus => planStates.find((s) => s.planId === id)?.status ?? "none";
    const day = today(t);
    const ctx = "error" in where ? null : where.ctx;
    const friends = FRIENDS.map((f) => {
      const row = rows.find((r) => r.friendId === f.id);
      const points = row?.points ?? 0;
      const level = levelOf(points);
      const done = { daily: row?.daily ?? {}, helpedWeek: row?.helpedWeek ?? null };
      return {
        id: f.id,
        points,
        level,
        levelName: LEVEL_NAMES[level],
        toNext: toNextLevel(points),
        here: ctx ? friendIsHere(f, ctx) : false,
        actions: f.actions.map((a) => ({
          action: a,
          price: f.price[a] ?? 0,
          error: ctx ? canAct(f, a, ctx, done, day) : "error" in where ? where.error : null,
        })),
      };
    });
    const buntyLevel = levelOf(pointsOf(rows).bunty ?? 0);
    return c.json({
      day: day.dayKey,
      now,
      friends,
      plans: plans.map((p) => ({ ...p, status: statusOf(p.planId), open: planOpen(p, t) })),
      loan: { ...loan, offered: loanOffered(buntyLevel, loan), amount: LOAN_AMOUNT },
      // Where the Player lives, so the friends' words follow it ({home}, {area}, {aunty}...).
      home,
      threads: friendInbox({
        points: pointsOf(rows),
        plans: plans.map((p) => ({ ...p, status: statusOf(p.planId) })),
        loan,
        dayKey: day.dayKey,
      }).map((t) => ({
        ...t,
        status: tellLine(t.status, home),
        messages: t.messages.map((m) => ({ ...m, text: tellLine(m.text, home) })),
      })),
    });
  });

  app.post("/plans/:planId/accept", async (c) => {
    const plan = planById(c.req.param("planId"));
    if (!plan) return c.json({ error: "unknown_plan" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const t = realToGame(now);
    const store = friendStore(db);
    const rows = await store.friendships(playerId);
    // Only this weekend's plans, from friends who asked.
    if (!plansFor(t, levelsOf(rows)).some((p) => p.planId === plan.planId))
      return c.json({ error: "not_offered" }, 409);
    if (!planOpen(plan, t)) return c.json({ error: "plan_over" }, 409);
    if (!(await store.acceptPlan(playerId, plan.planId, now))) return c.json({ error: "already_accepted" }, 409);
    return c.json({ planId: plan.planId, status: "accepted" }, 201);
  });

  /**
   * Keeps an accepted plan by being there with the friend: plays the outing. The friend paid the
   * bill; the Player's share goes to them by UPI. Mood, energy and Friendship rise, all in one
   * commit that only happens while the plan is still accepted.
   */
  app.post("/plans/:planId/keep", async (c) => {
    const plan = planById(c.req.param("planId"));
    if (!plan) return c.json({ error: "unknown_plan" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const where = await whereNow(db, playerId, now);
    if ("error" in where) return c.json({ error: where.error }, where.error === "no_life" ? 404 : 409);
    const failed = checkPlanAttendance(plan, { ...where.t, hour: hourOf(where.t) }, where.at);
    if (failed) return c.json({ error: failed }, 409);
    const store = friendStore(db);
    const [state] = await store.plans(playerId, [plan.planId]);
    if (state?.status !== "accepted") return c.json({ error: "not_accepted" }, 409);
    const share = outingShare(plan);
    const friend = friendById(plan.friend);
    const economy = await syncEconomy(db, playerId, now);
    if (economy.balance < share) return c.json({ error: "insufficient_funds", price: share }, 402);
    const needs = eat(await needsNow(db, playerId, now), { bhookh: 0, energy: plan.energy });
    const mood = addMood(economy.state.mood, plan.mood, now);
    const bankBalance = await economyStore(db).commit(
      playerId,
      economy.rev,
      { ...economy.state, mood },
      [{ amount: -share, note: `UPI to ${friend?.name ?? plan.friend}: ${plan.placeName} (aadha-aadha)` }],
      {
        need: share,
        require: store.planAccepted(playerId, plan.planId),
        extra: (guard) => store.keepOutingWrites(playerId, plan.planId, plan.friend, plan.points, needs, now, guard),
      },
    );
    if (bankBalance === null) return c.json({ error: "try_again" }, 409);
    return c.json({
      planId: plan.planId,
      status: "done",
      line: plan.arrive,
      scene: plan.scene,
      bill: { ...plan.bill, total: billTotal(plan), share },
      points: plan.points,
      mood: { delta: plan.mood, value: moodAt(mood, now) },
      needs,
      bankBalance,
    });
  });

  /** Skips a plan: a no to one on offer, or backing out of one accepted. Costs a little Friendship. */
  app.post("/plans/:planId/skip", async (c) => {
    const plan = planById(c.req.param("planId"));
    if (!plan) return c.json({ error: "unknown_plan" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const t = realToGame(now);
    const store = friendStore(db);
    const [rows, states] = await Promise.all([store.friendships(playerId), store.plans(playerId, [plan.planId])]);
    if (!plansFor(t, levelsOf(rows)).some((p) => p.planId === plan.planId))
      return c.json({ error: "not_offered" }, 409);
    if (!planOpen(plan, t)) return c.json({ error: "plan_over" }, 409);
    const from = states[0]?.status ?? "none";
    const penalty = skipPenalty(from);
    if (penalty === null || (from !== "none" && from !== "accepted")) return c.json({ error: "already_answered" }, 409);
    if (!(await store.skipPlan(playerId, plan.planId, plan.friend, from, penalty, now)))
      return c.json({ error: "try_again" }, 409);
    return c.json({ planId: plan.planId, status: "skipped", points: -penalty, line: SKIP_REPLY[from] });
  });

  app.post("/loan/lend", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const store = friendStore(db);
    const [rows, loan] = await Promise.all([store.friendships(playerId), store.loan(playerId)]);
    if (!loanOffered(levelOf(pointsOf(rows)[LOAN_FRIEND] ?? 0), loan)) return c.json({ error: "not_asked" }, 409);
    const bankBalance = await store.lend(playerId, LOAN_FRIEND, LOAN_AMOUNT, deps.now());
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: LOAN_AMOUNT }, 402);
    return c.json({ status: "lent", bankBalance, line: "Tu bhagwan hai bhai. Monday. Pakka." }, 201);
  });

  app.post("/loan/decline", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const store = friendStore(db);
    const [rows, loan] = await Promise.all([store.friendships(playerId), store.loan(playerId)]);
    if (!loanOffered(levelOf(pointsOf(rows)[LOAN_FRIEND] ?? 0), loan)) return c.json({ error: "not_asked" }, 409);
    if (!(await store.decline(playerId, LOAN_FRIEND, deps.now()))) return c.json({ error: "not_asked" }, 409);
    return c.json({ status: "declined" });
  });

  app.post("/loan/remind", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const store = friendStore(db);
    const loan = await store.loan(playerId);
    if (loan?.status !== "lent") return c.json({ error: "no_loan" }, 409);
    const days = gameMinutesBetween(loan.lentAt, now) / (24 * 60);
    if (reminderOutcome(loan, days) === "returns") {
      const bankBalance = await store.repay(playerId, loan.reminders, now);
      if (bankBalance === null) return c.json({ error: "no_loan" }, 409);
      return c.json({ status: "returned", line: LOAN_RETURN, bankBalance });
    }
    if (!(await store.remind(playerId, loan.reminders))) return c.json({ error: "no_loan" }, 409);
    return c.json({ status: "lent", reminders: loan.reminders + 1, line: loanExcuse(loan.reminders) });
  });

  app.post("/:id/:action", async (c) => {
    const friend = friendById(c.req.param("id"));
    if (!friend) return c.json({ error: "unknown_friend" }, 404);
    const action = Action.safeParse(c.req.param("action"));
    if (!action.success) return c.json({ error: "unknown_action" }, 404);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const where = await whereNow(db, playerId, now);
    if ("error" in where) return c.json({ error: where.error }, where.error === "no_life" ? 404 : 409);
    const store = friendStore(db);
    const row = (await store.friendships(playerId)).find((r) => r.friendId === friend.id);
    const day = today(where.t);
    const done = { daily: row?.daily ?? {}, helpedWeek: row?.helpedWeek ?? null };
    const refused = canAct(friend, action.data, where.ctx, done, day);
    if (refused) return c.json({ error: refused }, refused === "cannot" ? 400 : 409);

    const a: FriendAction = action.data;
    const price = friend.price[a] ?? 0;
    if (where.life.bankBalance < price) return c.json({ error: "insufficient_funds", price }, 402);
    const food = ACTION_NEEDS[a];
    const needs = food ? eat(await needsNow(db, playerId, now), food) : null;
    const bankBalance = await store.act(
      playerId,
      friend.id,
      a,
      { day: day.dayKey, week: day.weekKey },
      ACTION_POINTS[a],
      price,
      needs,
      now,
    );
    if (bankBalance === null) {
      const again = (await store.friendships(playerId)).find((r) => r.friendId === friend.id);
      const twice = a === "help" ? again?.helpedWeek === day.weekKey : again?.daily[a] === day.dayKey;
      return twice ? c.json({ error: "already_today" }, 409) : c.json({ error: "insufficient_funds", price }, 402);
    }
    const points = (row?.points ?? 0) + ACTION_POINTS[a];
    const level = levelOf(points);
    return c.json({
      friendId: friend.id,
      action: a,
      line: tellLine(friendLine(friend, a, level), (await storyHome(db, playerId)) ?? NO_HOME),
      points,
      level,
      levelUp: level > levelOf(row?.points ?? 0),
      bankBalance,
      needs,
    });
  });

  return app;
}
