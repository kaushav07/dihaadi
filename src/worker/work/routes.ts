import { Hono } from "hono";
import { z } from "zod";
import { startOfGameDay } from "../../shared/clock";
import { moodWorkFactor, withMood } from "../../shared/economy/mood";
import { gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { achievements } from "../../shared/linkedout";
import { needsAt, workPenalty } from "../../shared/needs";
import { roles } from "../../shared/roles";
import type { WorkItemTemplate } from "../../shared/schema/roles";
import type { Approach } from "../../shared/schema/work";
import { skills as allSkills } from "../../shared/skills";
import { approachesFor } from "../../shared/work/approaches";
import {
  findWorkItem,
  LOOKBACK_GAME_DAYS,
  type WorkContext,
  type WorkItem,
  workItemsBetween,
} from "../../shared/work/generate";
import {
  achievementsEarned,
  applySkillGains,
  outcomeLine,
  outcomeOf,
  skillsUsed,
  workQuality,
} from "../../shared/work/resolve";
import { dateOf, shiftDate } from "../../shared/work/schedule";
import { monthSummary, statusOf } from "../../shared/work/summary";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { economyStore } from "../economy/store";
import { jobsStore } from "../jobs/store";
import { inClass } from "../learning/in-class";
import { needsNow } from "../shop/needs-now";
import { shopStore } from "../shop/store";
import { workStore } from "./store";

const CompleteBody = z.object({ approachId: z.string().min(1).max(40) });

type Vars = { playerId: string; ctx: WorkContext; skills: Record<string, number>; approaches: Approach[] };

function skillView(id: string, level: number) {
  const skill = allSkills.find((s) => s.id === id);
  return { id, name: skill?.name ?? id, level, maxLevel: skill?.maxLevel ?? 10 };
}

/**
 * Work Items for the Player's current Job. They are generated from timestamps on every request (ADR 0005),
 * so reading costs one Job read, one Life read and one query for completion rows.
 */
export function workRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: Vars }>();
  app.use(requirePlayer(deps));
  app.use(async (c, next) => {
    const jobs = jobsStore(deps.db(c.env));
    const playerId = c.get("playerId");
    const [skills, job] = await Promise.all([jobs.lifeSkills(playerId), jobs.currentJob(playerId)]);
    if (!skills) return c.json({ error: "no_life" }, 404);
    if (!job) return c.json({ error: "no_job" }, 404);
    const role = roles.find((r) => r.id === job.roleId);
    const templates: WorkItemTemplate[] = role?.workItems ?? [];
    c.set("skills", skills);
    c.set("approaches", approachesFor(role));
    c.set("ctx", { playerId, jobStartedAt: job.startedAt.getTime(), schedule: job.workSchedule, templates });
    await next();
  });

  function template(ctx: WorkContext, item: WorkItem): WorkItemTemplate {
    const found = ctx.templates.find((t) => t.id === item.templateId);
    if (!found) throw new Error(`unknown Work Item template ${item.templateId}`);
    return found;
  }

  app.get("/items", async (c) => {
    const ctx = c.get("ctx");
    const levels = c.get("skills");
    const now = deps.now();
    const today = dateOf(now);
    const from = shiftDate(today, -LOOKBACK_GAME_DAYS);
    const items = workItemsBetween(ctx, startOfGameDay(from.year, from.month, from.day), now);
    const done = await workStore(deps.db(c.env)).completions(
      ctx.playerId,
      items.map((i) => i.id),
    );
    return c.json({
      now,
      approaches: c.get("approaches").map((a) => ({ id: a.id, label: a.label, hint: a.hint })),
      items: items.map((item) => {
        const t = template(ctx, item);
        const row = done.get(item.id);
        return {
          id: item.id,
          title: t.title,
          description: t.description,
          urgency: item.urgency,
          arrivesAt: item.arrivesAt,
          deadlineAt: item.deadlineAt,
          status: statusOf(item, new Set(done.keys()), now),
          skills: t.skills.map((id) => skillView(id, levels[id] ?? 0)),
          result: row
            ? { approachId: row.approachId, quality: row.quality, outcome: row.outcome, completedAt: row.completedAt }
            : null,
        };
      }),
    });
  });

  app.post("/items/:id/complete", async (c) => {
    const body = CompleteBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const approach = c.get("approaches").find((a) => a.id === body.data.approachId);
    if (!approach) return c.json({ error: "unknown_approach" }, 400);

    const ctx = c.get("ctx");
    const now = deps.now();
    const item = findWorkItem(ctx, c.req.param("id"), now);
    if (!item) return c.json({ error: "unknown_item" }, 404);
    const inClassNow = await inClass(deps.db(c.env), ctx.playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);

    const store = workStore(deps.db(c.env));
    if ((await store.completions(ctx.playerId, [item.id])).size > 0) return c.json({ error: "already_done" }, 409);
    if (statusOf(item, new Set(), now) === "missed") return c.json({ error: "deadline_passed" }, 410);

    const t = template(ctx, item);
    const levels = c.get("skills");
    // Hungry or tired, the work goes a little worse (never more than a nudge).
    const needsPenalty = workPenalty(await needsNow(deps.db(c.env), ctx.playerId, now));
    // A great mood lifts the work 5%, a low one drags it 5% (one mood: the economy's).
    const mood = await economyStore(deps.db(c.env)).mood(ctx.playerId, now);
    const quality = withMood(
      Math.max(0, workQuality({ approach, template: t, levels, seed: `${ctx.playerId}:${item.id}` }) - needsPenalty),
      mood,
    );
    const outcome = outcomeOf(quality);
    const grown = applySkillGains(levels, skillsUsed(approach, t), quality, item.urgency);
    const saved = await store.complete({
      row: {
        playerId: ctx.playerId,
        itemId: item.id,
        gameMonth: gameMonthKey(gameMonthOf(item.arrivesAt)),
        templateId: item.templateId,
        urgency: item.urgency,
        approachId: approach.id,
        quality,
        outcome,
        completedAt: new Date(now),
      },
      gains: grown.gains,
      achievementIds: achievementsEarned({ quality, urgency: item.urgency, completedAt: now }),
    });
    if (!saved) return c.json({ error: "already_done" }, 409);

    return c.json({
      id: item.id,
      approachId: approach.id,
      quality,
      outcome,
      line: outcomeLine(approach, outcome, `${ctx.playerId}:${item.id}`),
      completedAt: now,
      needsPenalty,
      moodFactor: moodWorkFactor(mood),
      gains: grown.gains.map((g) => ({ ...skillView(g.skillId, g.level), gain: g.gain })),
      achievements: achievements.filter((a) => saved.newAchievements.includes(a.id)),
    });
  });

  app.get("/summary", async (c) => {
    const ctx = c.get("ctx");
    const now = deps.now();
    const { year, month } = gameMonthOf(now);
    const done = await workStore(deps.db(c.env)).doneInMonth(ctx.playerId, gameMonthKey({ year, month }));
    return c.json(monthSummary(ctx, year, month, now, done));
  });

  return app;
}
