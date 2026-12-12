import { Hono } from "hono";
import { z } from "zod";
import { companies } from "../../shared/companies";
import { atsDecidesAt, atsDecision, jdGap, meetsJd } from "../../shared/jobs/ats";
import { gameDateKey, gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { findPosting, type JobPosting, postingsInMonth } from "../../shared/jobs/postings";
import { computeTenure } from "../../shared/linkedout";
import { roles } from "../../shared/roles";
import { skills } from "../../shared/skills";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { JobApplicationRow, JobRow } from "../db/schema";
import { jobsStore } from "./store";

export type JobsDeps = SessionDeps & { newId: () => string };

export const POSTINGS_PAGE_SIZE = 10;
/** Pending applications a Player may have at once. */
export const MAX_PENDING = 10;

const PostingsQuery = z.object({
  company: z.string().max(40).optional(),
  /** Fresher openings only, Level Postings only, or both (the default). */
  track: z.enum(["all", "fresher", "experienced"]).default("all"),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

const ApplyBody = z.object({ postingId: z.string().min(1).max(80) });

function companyName(id: string): string {
  return companies.find((c) => c.id === id)?.name ?? id;
}

function postingView(p: JobPosting) {
  return {
    ...p,
    companyName: companyName(p.companyId),
    jd: {
      ...p.jd,
      roleName: roles.find((r) => r.id === p.jd.roleId)?.name ?? p.jd.roleId,
      skills: p.jd.skills.map((s) => ({ ...s, name: skills.find((k) => k.id === s.skillId)?.name ?? s.skillId })),
    },
  };
}

function applicationView(a: JobApplicationRow) {
  return {
    id: a.id,
    posting: postingView(a.posting),
    appliedAt: a.appliedAt,
    decidesAt: a.decidesAt,
    status: a.status,
    atsScore: a.atsScore,
    atsReason: a.atsReason,
    offerExpiresAt: a.offerExpiresAt,
  };
}

/** A Job as the API shows it; `ctc` only for its own Player. */
export function jobView(j: JobRow, own: boolean) {
  return {
    companyId: j.companyId,
    companyName: companyName(j.companyId),
    roleId: j.roleId,
    roleName: roles.find((r) => r.id === j.roleId)?.name ?? j.roleId,
    level: j.level,
    title: j.title,
    ...(own ? { ctc: j.ctc, workSchedule: j.workSchedule } : {}),
    startedAt: j.startedAt,
    startedGameDate: j.startedGameDate,
  };
}

/** The Postings closest to the Player's CV first (those it meets lead), ties keeping their order. */
export function closestFirst<P>(postings: P[], gap: (p: P) => number): P[] {
  return postings
    .map((p, i) => ({ p, i, g: gap(p) }))
    .sort((a, b) => a.g - b.g || a.i - b.i)
    .map((x) => x.p);
}

/**
 * Job Postings, applications and the current Job. Postings are generated per game month; the
 * ATS decides an application a few game days after it is made, worked out lazily whenever the
 * Player next reads (or adds to) their applications, so no cron or timer is needed (ADR 0005).
 */
export function jobsRoutes(deps: JobsDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string; skills: Record<string, number> } }>();
  app.use(requirePlayer(deps));
  app.use(async (c, next) => {
    const skills = await jobsStore(deps.db(c.env)).lifeSkills(c.get("playerId"));
    if (!skills) return c.json({ error: "no_life" }, 404);
    c.set("skills", skills);
    await next();
  });

  /** Applies every ATS decision that is due and expires Offers that ran out. */
  async function resolveDue(env: Env, playerId: string, cvSkills: Record<string, number>, now: number) {
    const store = jobsStore(deps.db(env));
    const at = new Date(now);
    const [due, expired] = await Promise.all([store.duePending(playerId, at), store.expiredOffers(playerId, at)]);
    if (due.length > 0) {
      const stints = await store.stints(playerId);
      for (const a of due) {
        // The CV as it stood when the decision fell due.
        const cv = { skills: cvSkills, tenureMonths: computeTenure(stints, a.decidesAt.getTime()).months };
        await store.decide(a, atsDecision(cv, a.posting.jd, `${playerId}:${a.postingId}`), at);
      }
    }
    await store.expire(expired.map((e) => e.id));
  }

  app.get("/postings", async (c) => {
    const query = PostingsQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "invalid_query" }, 400);
    const { company, page, track } = query.data;
    const list = company === undefined ? companies : companies.filter((co) => co.id === company);
    if (list.length === 0) return c.json({ error: "unknown_company" }, 400);

    const now = deps.now();
    const month = gameMonthOf(now);
    const store = jobsStore(deps.db(c.env));
    const playerId = c.get("playerId");
    // Whether the Player's CV meets the JD today, so a fresher can see what is in reach: those first.
    const cv = { skills: c.get("skills"), tenureMonths: computeTenure(await store.stints(playerId), now).months };
    const all = closestFirst(
      postingsInMonth(month, list).filter((p) => track === "all" || (track === "fresher") === (p.jd.fresher === true)),
      (p) => jdGap(cv, p.jd),
    );
    const pageItems = all.slice((page - 1) * POSTINGS_PAGE_SIZE, page * POSTINGS_PAGE_SIZE);
    const statuses = await store.statusesFor(
      playerId,
      pageItems.map((p) => p.id),
    );
    return c.json({
      month: gameMonthKey(month),
      page,
      pages: Math.max(1, Math.ceil(all.length / POSTINGS_PAGE_SIZE)),
      postings: pageItems.map((p) => ({
        ...postingView(p),
        applicationStatus: statuses.get(p.id) ?? null,
        youQualify: meetsJd(cv, p.jd),
      })),
    });
  });

  app.post("/applications", async (c) => {
    const body = ApplyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const posting = findPosting(body.data.postingId);
    if (!posting) return c.json({ error: "unknown_posting" }, 404);
    const now = deps.now();
    if (posting.month !== gameMonthKey(gameMonthOf(now))) return c.json({ error: "posting_closed" }, 410);

    const playerId = c.get("playerId");
    const store = jobsStore(deps.db(c.env));
    await resolveDue(c.env, playerId, c.get("skills"), now);
    if ((await store.pendingCount(playerId)) >= MAX_PENDING) return c.json({ error: "too_many_pending" }, 429);

    const id = deps.newId();
    const applied = await store.apply({
      id,
      playerId,
      posting,
      appliedAt: new Date(now),
      decidesAt: new Date(atsDecidesAt(now)),
    });
    if (!applied) return c.json({ error: "already_applied" }, 409);
    const row = await store.application(playerId, id);
    return row ? c.json(applicationView(row), 201) : c.json({ error: "not_found" }, 404);
  });

  app.get("/applications", async (c) => {
    const playerId = c.get("playerId");
    await resolveDue(c.env, playerId, c.get("skills"), deps.now());
    const rows = await jobsStore(deps.db(c.env)).applications(playerId);
    return c.json({ applications: rows.map(applicationView) });
  });

  app.post("/applications/:id/accept", async (c) => {
    const playerId = c.get("playerId");
    const now = deps.now();
    const store = jobsStore(deps.db(c.env));
    await resolveDue(c.env, playerId, c.get("skills"), now);
    const application = await store.application(playerId, c.req.param("id"));
    if (!application) return c.json({ error: "not_found" }, 404);
    if (application.status !== "offered") return c.json({ error: "not_offered", status: application.status }, 409);

    const company = companies.find((co) => co.id === application.companyId);
    if (!company) return c.json({ error: "unknown_company" }, 409);
    const { jd } = application.posting;
    const job: JobRow = {
      playerId,
      companyId: company.id,
      roleId: jd.roleId,
      level: jd.level,
      title: jd.title,
      ctc: jd.ctc,
      workSchedule: company.workSchedule,
      startedAt: new Date(now),
      startedGameDate: gameDateKey(now),
    };
    // One Job at a time in v0.1: switching needs a Notice Period, which comes later.
    if (!(await store.startJob(job, application.id))) return c.json({ error: "already_employed" }, 409);
    return c.json({ job: jobView(job, true) }, 201);
  });

  app.get("/current", async (c) => {
    const job = await jobsStore(deps.db(c.env)).currentJob(c.get("playerId"));
    return c.json({ job: job ? jobView(job, true) : null });
  });

  return app;
}
