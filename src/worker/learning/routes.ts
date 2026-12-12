import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, realToGame } from "../../shared/clock";
import {
  atInstitute,
  COURSES,
  canStillLearn,
  courseById,
  INSTITUTE,
  instituteOpen,
  SELF_STUDY,
  SELF_STUDY_SKILLS,
} from "../../shared/learning";
import { eat } from "../../shared/needs";
import { skills as allSkills } from "../../shared/skills";
import { hourOf } from "../../shared/world/hours";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import type { StudySessionRow } from "../db/schema";
import { cardRefused, PayVia, paymentFor } from "../economy/payment";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { needsNow } from "../shop/needs-now";
import { learningStore } from "./store";

const EnrolBody = z.object({ courseId: z.string().min(1).max(40), pay: PayVia });
const SelfStudyBody = z.object({ skillId: z.string().min(1).max(40) });

/** "UPSC prep · library" for an exam sitting's `track:mode`. */
function examSittingName(id: string): string {
  const [track, mode] = id.split(":");
  return `${track === "cat" ? "CAT" : "UPSC"} prep · ${mode ?? "study"}`;
}

function skillName(id: string): string {
  return allSkills.find((s) => s.id === id)?.name ?? id;
}

function sittingView(s: StudySessionRow) {
  return {
    id: s.id,
    kind: s.kind,
    courseId: s.courseId,
    name:
      s.kind === "course"
        ? (courseById(s.courseId ?? "")?.name ?? "Course")
        : s.kind === "exam"
          ? examSittingName(s.courseId ?? "")
          : SELF_STUDY.name,
    skillId: s.skillId,
    skillName: skillName(s.skillId),
    startedAt: s.startedAt.getTime(),
    endsAt: s.endsAt.getTime(),
  };
}

/** What a finished sitting taught. */
type Learned = { skillId: string; skillName: string; from: number; to: number };

/** Finishes the open sitting if its time is up; returns what it taught. */
async function finishDue(db: Db, playerId: string, levels: Record<string, number>, now: number) {
  const store = learningStore(db);
  const open = await store.open(playerId);
  if (!open || open.endsAt.getTime() > now) return { open, levels, learned: null as Learned | null };
  const after = await store.finish(open, now);
  if (!after) return { open: await store.open(playerId), levels, learned: null };
  if (open.kind === "exam") return { open: null, levels: after, learned: null };
  const learned: Learned = {
    skillId: open.skillId,
    skillName: skillName(open.skillId),
    from: levels[open.skillId] ?? 0,
    to: after[open.skillId] ?? 0,
  };
  return { open: null, levels: after, learned };
}

/**
 * Learning without a Job (or after work). `GET /learning` is the institute's courses, self-study
 * and the open sitting (finishing it first if its time is up); `POST /learning/enrol` pays for a
 * course at the Laxmi Nagar institute; `POST /learning/self-study` starts free tutorials at home
 * for Energy; `POST /learning/cancel` walks out of the open sitting. Fees, gains and caps come from `shared/learning`, never the client.
 */
export function learningRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const { open, levels, learned } = await finishDue(db, playerId, life.skills, now);
    const [here, needs, done] = await Promise.all([
      locationStore(db).get(playerId, now),
      needsNow(db, playerId, now),
      learningStore(db).coursesDone(playerId),
    ]);
    const level = (id: string) => levels[id] ?? 0;
    return c.json({
      institute: {
        name: INSTITUTE.name,
        tagline: INSTITUTE.tagline,
        open: INSTITUTE.open,
        close: INSTITUTE.close,
        here: !here.trip && atInstitute(here.place, life.areaId),
        openNow: instituteOpen(hourOf(realToGame(now))),
      },
      courses: COURSES.map((course) => ({
        ...course,
        skillName: skillName(course.skillId),
        level: level(course.skillId),
        canLearn: canStillLearn(level(course.skillId), course.skillId, course.upTo),
        done: done[course.id] ?? 0,
      })),
      selfStudy: {
        ...SELF_STUDY,
        atHome: !here.trip && here.place.kind === "home",
        energyNow: needs.energy,
        skills: SELF_STUDY_SKILLS.map((id) => ({
          skillId: id,
          name: skillName(id),
          level: level(id),
          canLearn: canStillLearn(level(id), id, SELF_STUDY.upTo),
        })),
      },
      session: open ? sittingView(open) : null,
      learned,
      bankBalance: life.bankBalance,
      now,
    });
  });

  app.post("/enrol", async (c) => {
    const body = EnrolBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const course = courseById(body.data.courseId);
    if (!course) return c.json({ error: "unknown_course" }, 404);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    if (!atInstitute(here.place, life.areaId)) return c.json({ error: "not_at_institute" }, 409);
    if (!instituteOpen(hourOf(realToGame(now)))) return c.json({ error: "closed" }, 409);
    const { open, levels } = await finishDue(db, playerId, life.skills, now);
    if (open) return c.json({ error: "busy", session: sittingView(open) }, 409);
    if (!canStillLearn(levels[course.skillId] ?? 0, course.skillId, course.upTo)) {
      return c.json({ error: "too_advanced" }, 409);
    }
    const via = body.data.pay;
    if (via === "upi" && life.bankBalance < course.fee) {
      return c.json({ error: "insufficient_funds", price: course.fee }, 402);
    }
    const pay = await paymentFor(db, playerId, via, course.fee, `${INSTITUTE.name}: ${course.name}`, now);
    if ("error" in pay) return cardRefused(pay.error);
    const sitting = {
      id: deps.newId(),
      playerId,
      kind: "course" as const,
      courseId: course.id,
      skillId: course.skillId,
      gain: course.gain,
      upTo: course.upTo,
      fee: course.fee,
      startedAt: new Date(now),
      endsAt: new Date(addGameMinutes(now, course.hours * 60)),
    };
    const bankBalance = await learningStore(db).enrolPaid(pay, sitting);
    if (bankBalance === null) {
      const busy = await learningStore(db).open(playerId);
      if (busy) return c.json({ error: "busy", session: sittingView(busy) }, 409);
      return c.json({ error: via === "card" ? "over_limit" : "insufficient_funds", price: course.fee }, 402);
    }
    return c.json({ session: sittingView({ ...sitting, doneAt: null }), bankBalance, now }, 201);
  });

  app.post("/self-study", async (c) => {
    const body = SelfStudyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { skillId } = body.data;
    if (!SELF_STUDY_SKILLS.includes(skillId)) return c.json({ error: "unknown_skill" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    if (here.place.kind !== "home") return c.json({ error: "not_at_home" }, 409);
    const { open, levels } = await finishDue(db, playerId, life.skills, now);
    if (open) return c.json({ error: "busy", session: sittingView(open) }, 409);
    if (!canStillLearn(levels[skillId] ?? 0, skillId, SELF_STUDY.upTo)) return c.json({ error: "too_advanced" }, 409);
    const needs = await needsNow(db, playerId, now);
    if (needs.energy < SELF_STUDY.energy) return c.json({ error: "too_tired", energy: needs.energy }, 409);
    const sitting = {
      id: deps.newId(),
      playerId,
      kind: "self" as const,
      courseId: null,
      skillId,
      gain: SELF_STUDY.gain,
      upTo: SELF_STUDY.upTo,
      fee: 0,
      startedAt: new Date(now),
      endsAt: new Date(addGameMinutes(now, SELF_STUDY.hours * 60)),
    };
    const after = eat(needs, { bhookh: 0, energy: -SELF_STUDY.energy });
    if (!(await learningStore(db).selfStudy(sitting, after, now))) {
      const busy = await learningStore(db).open(playerId);
      return c.json({ error: "busy", ...(busy ? { session: sittingView(busy) } : {}) }, 409);
    }
    return c.json({ session: sittingView({ ...sitting, doneAt: null }), needs: after, now }, 201);
  });

  /** Leaves class early: the open sitting is dropped (no Skill, no refund), and the Player is free. */
  app.post("/cancel", async (c) => {
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const now = deps.now();
    const open = await learningStore(db).open(playerId);
    if (!open || open.endsAt.getTime() <= now) return c.json({ error: "no_session" }, 409);
    if (!(await learningStore(db).cancel(playerId, open.id, now))) return c.json({ error: "no_session" }, 409);
    return c.json({ cancelled: sittingView(open), now });
  });

  return app;
}
