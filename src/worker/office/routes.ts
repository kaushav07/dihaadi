import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { rosterSeed } from "../../shared/attendance";
import { realToGame, startOfGameDay } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { addMood } from "../../shared/economy/family";
import {
  answerEvent,
  answerLunch,
  appraisalSeason,
  giveSanta,
  lunchInviteOn,
  managerLabel,
  nudgeManager,
  type OfficeLife,
  officeEventOn,
  punchIn,
  SANTA_BUDGET,
  santaOptions,
  shiftNow,
  weekOf,
  wfhAllowance,
  wfhInWeek,
  workFromHome,
  workMood,
  writeSelfReview,
} from "../../shared/economy/office-life";
import { type EconomyState, type Move, notify } from "../../shared/economy/state";
import { gameMonthKey, gameMonthOf } from "../../shared/jobs/game-time";
import { ncrMap } from "../../shared/map";
import { roles } from "../../shared/roles";
import type { Company } from "../../shared/schema/companies";
import { BAG_LIMIT } from "../../shared/shop";
import { LOOKBACK_GAME_DAYS, workItemsBetween } from "../../shared/work/generate";
import { dateOf, shiftDate } from "../../shared/work/schedule";
import { officeTheme } from "../../shared/world/office-theme";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import type { Db } from "../db";
import { type JobRow, playerEconomy, playerItems } from "../db/schema";
import { type Extra, economyStore } from "../economy/store";
import { syncEconomy } from "../economy/sync";
import { locationStore } from "../location/store";
import { shopStore } from "../shop/store";
import { workStore } from "../work/store";

const RatingBody = z.object({
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
});
const LunchBody = z.object({ go: z.boolean() });
const SantaBody = z.object({ itemId: z.string().min(1).max(60) });
const ChoiceBody = z.object({ choice: z.string().min(1).max(40) });

type Ctx = {
  playerId: string;
  now: number;
  state: EconomyState;
  rev: string;
  balance: number;
  job: JobRow | null;
  company: Company | null;
  here: Awaited<ReturnType<ReturnType<typeof locationStore>["get"]>>;
};

/** The game date ("2027-03-14") at a real instant. */
function dateKeyOf(now: number): string {
  const t = realToGame(now);
  return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

function themeFor(company: Company | null) {
  const hub = company ? ncrMap.hubs.find((h) => h.id === company.officeHubId) : undefined;
  return officeTheme({ hubId: hub?.id, cityId: hub?.cityId, companyId: company?.id });
}

/**
 * Work Items that came due since they were last counted move the manager's mood: missed ones
 * down, well-done ones up. Counting starts the first time office life is looked at.
 */
async function countWork(db: Db, playerId: string, job: JobRow, office: OfficeLife, now: number) {
  if (office.workCountedTo === null) return { ...office, workCountedTo: now };
  if (office.workCountedTo >= now) return office;
  const role = roles.find((r) => r.id === job.roleId);
  const templates = role?.workItems ?? [];
  const ctx = { playerId, jobStartedAt: job.startedAt.getTime(), schedule: job.workSchedule, templates };
  const from = shiftDate(dateOf(office.workCountedTo), -LOOKBACK_GAME_DAYS);
  const oldest = shiftDate(dateOf(now), -LOOKBACK_GAME_DAYS);
  const start = Math.max(
    startOfGameDay(from.year, from.month, from.day),
    startOfGameDay(oldest.year, oldest.month, oldest.day),
  );
  const due = workItemsBetween(ctx, start, now).filter(
    (i) => i.deadlineAt > (office.workCountedTo ?? now) && i.deadlineAt <= now,
  );
  const done = await workStore(db).completions(
    playerId,
    due.map((i) => i.id),
  );
  const missed = due.filter((i) => !done.has(i.id)).length;
  const qualities = [...done.values()].map((r) => r.quality);
  return { ...nudgeManager(office, workMood(missed, qualities)), workCountedTo: now };
}

/**
 * Office life: the manager's mood, punching in at the biometric machine, work-from-home days,
 * the self-review, Friday team lunches, Secret Santa and office events. Every route first brings
 * the economy up to date and counts Work Items that came due, then changes the economy document
 * in one revision-guarded batch (with the money for lunches and gifts).
 */
export function officeRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  async function load(db: Db, playerId: string, now: number): Promise<Ctx | null> {
    const store = economyStore(db);
    if ((await store.balance(playerId)) === null) return null;
    const synced = await syncEconomy(db, playerId, now);
    const [job, here] = await Promise.all([store.job(playerId), locationStore(db).get(playerId, now)]);
    const company = job ? (companies.find((c) => c.id === job.companyId) ?? null) : null;
    let state = synced.state;
    let rev = synced.rev;
    if (job) {
      const office = await countWork(db, playerId, job, state.office, now);
      if (office !== state.office) {
        // Saved on its own so a read keeps the count; a lost race means another request counted.
        const next = { ...state, office };
        if ((await store.commit(playerId, rev, next, [])) !== null) {
          const fresh = await store.load(playerId);
          state = fresh.state;
          rev = fresh.rev;
        }
      }
    }
    return { playerId, now, state, rev, balance: synced.balance, job, company, here };
  }

  function view(ctx: Ctx) {
    const { state, job, company, now, here, playerId } = ctx;
    const o = state.office;
    const t = realToGame(now);
    const today = dateKeyOf(now);
    const shift = job && company ? shiftNow(job.workSchedule, rosterSeed(playerId), now) : null;
    const theme = themeFor(company);
    const lunch = job ? lunchInviteOn(playerId, today, theme) : null;
    const event = shift ? officeEventOn(playerId, shift.date) : null;
    const letter =
      o.letter && state.career.lastAppraisal && o.letter.month === state.career.lastAppraisal.month
        ? { ...state.career.lastAppraisal, drama: o.letter.drama }
        : null;
    const atOffice = !here.trip && here.place.kind === "hub" && here.place.id === company?.officeHubId;
    return {
      employed: job !== null,
      company: company && { id: company.id, name: company.name, hubId: company.officeHubId },
      theme,
      manager: { mood: o.managerMood, ...managerLabel(o.managerMood) },
      streak: o.streak,
      shift: shift && {
        date: shift.date,
        startsAt: shift.startsAt,
        lateAt: shift.lateAt,
        endsAt: shift.endsAt,
        punched: o.punches[shift.date] ?? null,
      },
      here: { atOffice, atHome: !here.trip && here.place.kind === "home" },
      wfh: job
        ? { allowance: wfhAllowance(job.workSchedule), used: wfhInWeek(o, shift?.date ?? today) }
        : { allowance: 0, used: 0 },
      season: job ? appraisalSeason(t.month) : null,
      selfReview: o.selfReview?.year === t.year ? o.selfReview.rating : null,
      letter,
      lunch: lunch && { ...lunch, answered: o.lunchWeek === weekOf(today) },
      santa:
        job && t.month === 12
          ? {
              budget: SANTA_BUDGET,
              options: santaOptions(),
              done: o.santa?.year === t.year ? o.santa : null,
            }
          : null,
      event: event && {
        id: event.id,
        title: event.title,
        line: event.line,
        choices: event.choices.map((c) => ({ id: c.id, label: c.label, cost: c.cost })),
        answered: o.events[`${shift?.date}:${event.id}`] ?? null,
      },
    };
  }

  type Decision =
    | { state: EconomyState; moves?: Move[]; extra?: Extra; result: Record<string, unknown> }
    | { error: string; status: 402 | 403 | 404 | 409 };

  function change<S extends z.ZodTypeAny | null>(
    path: string,
    schema: S,
    decide: (ctx: Ctx & { body: S extends z.ZodTypeAny ? z.infer<S> : undefined; db: Db; bag: number }) => Decision,
    opts: { bag?: boolean } = {},
  ) {
    app.post(path, async (c) => {
      let body: unknown;
      if (schema) {
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
        body = parsed.data;
      }
      const db = deps.db(c.env);
      const now = deps.now();
      const ctx = await load(db, c.get("playerId"), now);
      if (!ctx) return c.json({ error: "no_life" }, 404);
      if (!ctx.job || !ctx.company) return c.json({ error: "no_job" }, 404);
      const bag = opts.bag ? (await shopStore(db).bag(ctx.playerId)).length : 0;
      const out = decide({ ...ctx, db, bag, body: body as never });
      if ("error" in out) return c.json({ error: out.error }, out.status);
      const moves = out.moves ?? [];
      const need = -moves.reduce((n, m) => n + Math.min(0, m.amount), 0);
      if (need > ctx.balance) return c.json({ error: "insufficient_funds", price: need }, 402);
      const after = await economyStore(db).commit(ctx.playerId, ctx.rev, out.state, moves, { need, extra: out.extra });
      if (after === null) return c.json({ error: "try_again" }, 409);
      const fresh = await load(db, ctx.playerId, now);
      return c.json({ ...(fresh ? view(fresh) : {}), ...out.result, balance: after }, 201);
    });
  }

  const month = (now: number) => gameMonthKey(gameMonthOf(now));
  const withOffice = (state: EconomyState, office: OfficeLife): EconomyState => ({ ...state, office });

  app.get("/", async (c) => {
    const ctx = await load(deps.db(c.env), c.get("playerId"), deps.now());
    if (!ctx) return c.json({ error: "no_life" }, 404);
    return c.json(view(ctx));
  });

  // The biometric machine: only at your own office, during your shift.
  change("/punch", null, ({ state, job, company, here, now, playerId }) => {
    if (here.trip || here.place.kind !== "hub" || here.place.id !== company?.officeHubId)
      return { error: "not_at_office", status: 403 };
    const shift = job && shiftNow(job.workSchedule, rosterSeed(playerId), now);
    if (!shift) return { error: "no_shift_now", status: 409 };
    const r = punchIn(state.office, shift, now);
    if ("error" in r) return { error: r.error, status: 409 };
    return { state: withOffice(state, r.office), result: { punched: r.kind, line: r.line } };
  });

  // The home laptop: work from home, no commute.
  change("/wfh", null, ({ state, job, here, now, playerId }) => {
    if (here.trip || here.place.kind !== "home") return { error: "not_at_home", status: 403 };
    const shift = job && shiftNow(job.workSchedule, rosterSeed(playerId), now);
    if (!job || !shift) return { error: "no_shift_now", status: 409 };
    const r = workFromHome(state.office, shift, wfhAllowance(job.workSchedule));
    if ("error" in r) return { error: r.error, status: 409 };
    return { state: withOffice(state, r.office), result: { punched: r.kind, line: r.line, over: r.over } };
  });

  change("/self-review", RatingBody, ({ state, now, body }) => {
    const t = realToGame(now);
    const r = writeSelfReview(state.office, t.year, t.month, body.rating);
    if ("error" in r) return { error: r.error, status: 409 };
    const line =
      body.rating === 5
        ? "Submitted: 'Exceeded all expectations, including my own.' Bold."
        : `Submitted with a ${body.rating}/5 and three bullet points that took two hours.`;
    return {
      state: notify(withOffice(state, r), { month: month(now), kind: "career", text: `Self-review: ${line}` }),
      result: { line },
    };
  });

  change("/lunch", LunchBody, ({ state, now, playerId, company, body }) => {
    const today = dateKeyOf(now);
    const invite = lunchInviteOn(playerId, today, themeFor(company));
    if (!invite) return { error: "no_lunch_today", status: 409 };
    const r = answerLunch(state.office, today, invite, body.go);
    if ("error" in r) return { error: r.error, status: 409 };
    const next = { ...withOffice(state, r.office), mood: r.mood ? addMood(state.mood, r.mood, now) : state.mood };
    return {
      state: next,
      moves: r.cost > 0 ? [{ amount: -r.cost, note: `Team lunch: ${invite.name}` }] : [],
      result: { line: r.line },
    };
  });

  change(
    "/santa",
    SantaBody,
    ({ state, now, playerId, body, bag, db }) => {
      const t = realToGame(now);
      const r = giveSanta(state.office, playerId, t.year, t.month, body.itemId);
      if ("error" in r) return { error: r.error, status: 409 };
      const gift = santaOptions().find((i) => i.id === body.itemId);
      return {
        state: notify(
          { ...withOffice(state, r.office), mood: addMood(state.mood, r.mood, now) },
          { month: month(now), kind: "career", text: `Secret Santa: ${r.line}` },
        ),
        moves: [{ amount: -r.cost, note: `Secret Santa gift: ${gift?.name ?? body.itemId}` }],
        // The gift you get lands in the bag, unless the bag is full.
        extra:
          bag < BAG_LIMIT
            ? (g) => [
                db.insert(playerItems).select(
                  db
                    .select({
                      id: sql<string>`${`${playerId}:santa:${t.year}`}`.as("id"),
                      playerId: sql<string>`${playerId}`.as("player_id"),
                      itemId: sql<string>`${r.gotItem}`.as("item_id"),
                      source: sql<string>`'santa'`.as("source"),
                      availableAt: sql<number>`${now}`.as("available_at"),
                    })
                    .from(playerEconomy)
                    .where(and(eq(playerEconomy.playerId, playerId), g)),
                ),
              ]
            : undefined,
        result: { line: r.line, got: r.got, gotItem: r.gotItem },
      };
    },
    { bag: true },
  );

  change("/event", ChoiceBody, ({ state, job, now, playerId, body }) => {
    const shift = job && shiftNow(job.workSchedule, rosterSeed(playerId), now);
    const event = shift ? officeEventOn(playerId, shift.date) : null;
    if (!shift || !event) return { error: "no_event_today", status: 409 };
    const r = answerEvent(state.office, shift.date, event, body.choice);
    if ("error" in r) return { error: r.error, status: 409 };
    const { choice } = r;
    return {
      state: { ...withOffice(state, r.office), mood: addMood(state.mood, choice.mood, now) },
      moves: choice.cost > 0 ? [{ amount: -choice.cost, note: `Office: ${event.title}` }] : [],
      result: { line: choice.reply },
    };
  });

  return app;
}
