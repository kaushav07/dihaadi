import { sql } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes, gameToReal, realToGame } from "../../shared/clock";
import { addMood } from "../../shared/economy/family";
import { notify } from "../../shared/economy/state";
import { addGameDays, gameDaysBetween } from "../../shared/jobs/game-time";
import {
  BOOK_AHEAD_DAYS,
  DRIVING_FEE,
  LEARNER_FEE,
  learnerFor,
  learnerStatus,
  rto,
  SLOT_HOURS,
  slotOpen,
  TRACK_PASS,
} from "../../shared/rto";
import { licenceTest, passesLicence, type VehicleKind } from "../../shared/vehicle";
import { licences } from "../db/schema";
import { vehicleStore } from "../vehicle/store";
import type { Change } from "./routes";

const KindSchema = z.enum(["two-wheeler", "car"]);
const LearnerBody = z.object({ kind: KindSchema, answers: z.record(z.string().max(40), z.number().int()) });
const BookBody = z.object({
  kind: KindSchema,
  rtoId: z.string().min(1).max(40),
  /** Game days from today: 1 is tomorrow. */
  inDays: z.number().int().min(1).max(BOOK_AHEAD_DAYS),
  hour: z.number().int().min(0).max(23),
});
const TestBody = z.object({ score: z.number().int().min(0).max(100) });

const KIND_NAME: Record<VehicleKind, string> = { "two-wheeler": "MCWG (two-wheeler)", car: "LMV (car)" };

/** The learner's test for a class on a game day: the same ten questions until the day turns. */
export function learnerQuestions(playerId: string, kind: VehicleKind, now: number) {
  const t = realToGame(now);
  return licenceTest(`${playerId}|ll|${kind}|${t.year}-${t.month}-${t.day}`);
}

/** One game hour from `at`, in real ms (game hours run at the month's speed). */
const gameHourMs = (at: number) => addGameMinutes(at, 60) - at;

/**
 * The road to a driving licence. `GET /rto/ll/:kind` sets the learner's test (no answers);
 * `POST /rto/ll` sits it (₹200, pass or fail); after 30 game days `POST /rto/book` books a
 * driving test slot at an RTO (₹1,000); `POST /rto/test` drives the track in the slot, and a
 * pass files the licence in the `licences` rows the drive's no-licence check reads.
 */
export function rtoRoutes(
  app: Hono<{ Bindings: Env; Variables: { playerId: string } }>,
  change: Change,
  now: () => number,
) {
  app.get("/rto/ll/:kind", (c) => {
    const kind = KindSchema.safeParse(c.req.param("kind"));
    if (!kind.success) return c.json({ error: "invalid_kind" }, 400);
    const questions = learnerQuestions(c.get("playerId"), kind.data, now()).map(({ answer: _a, ...q }) => q);
    return c.json({ kind: kind.data, fee: LEARNER_FEE, questions });
  });

  change("/rto/ll", LearnerBody, async ({ body, state, now, month, playerId, db }) => {
    const { kind, answers } = body as z.infer<typeof LearnerBody>;
    if ((await vehicleStore(db).get(playerId)).licences.includes(kind)) return { error: "has_licence", status: 409 };
    const held = learnerFor(state.rto, kind);
    if (held && learnerStatus(held, gameDaysBetween(held.issuedAt, now)) !== "expired")
      return { error: "has_learner", status: 409 };
    const questions = learnerQuestions(playerId, kind, now);
    const passed = passesLicence(questions, answers);
    const right = questions.filter((q) => answers[q.id] === q.answer).length;
    const learners = passed
      ? [...state.rto.learners.filter((l) => l.kind !== kind), { kind, issuedAt: now }]
      : state.rto.learners;
    return {
      state: notify(
        { ...state, rto: { ...state.rto, learners } },
        {
          month,
          kind: "home",
          text: passed
            ? `Learner's licence (${KIND_NAME[kind]}) mil gaya! ${right}/10. 30 din baad driving test slot book karo. 'L' board lagana mat bhoolna.`
            : `Learner's test: ${right}/10. 6 chahiye the. Fees gayi, kal phir try karo.`,
        },
      ),
      moves: [{ amount: -LEARNER_FEE, note: `Learner's licence test (${KIND_NAME[kind]})` }],
      result: { learner: { passed, right, of: questions.length } },
    };
  });

  change("/rto/book", BookBody, ({ body, state, now, month }) => {
    const b = body as z.infer<typeof BookBody>;
    const office = rto(b.rtoId);
    if (!office || !SLOT_HOURS.includes(b.hour)) return { error: "no_such_slot", status: 404 };
    const held = learnerFor(state.rto, b.kind);
    const status = learnerStatus(held, held ? gameDaysBetween(held.issuedAt, now) : 0);
    if (status !== "ready") return { error: status === "waiting" ? "learner_wait" : "needs_learner", status: 409 };
    const booked = state.rto.slot;
    if (booked && now < addGameMinutes(booked.at, 120)) return { error: "has_slot", status: 409 };
    const day = realToGame(addGameDays(now, b.inDays));
    const at = gameToReal({ year: day.year, month: day.month, day: day.day, hour: b.hour, minute: 0 });
    return {
      state: notify(
        { ...state, rto: { ...state.rto, slot: { kind: b.kind, rtoId: office.id, at } } },
        {
          month,
          kind: "home",
          text: `Driving test slot: ${office.name}, ${day.day}/${day.month} at ${b.hour}:00. Learner's, Aadhaar aur apni gaadi le jaana.`,
        },
      ),
      moves: [{ amount: -DRIVING_FEE, note: `Driving licence + test slot (${KIND_NAME[b.kind]})` }],
    };
  });

  change("/rto/test", TestBody, async ({ body, state, ctx, now, month, playerId, db }) => {
    const { score } = body as z.infer<typeof TestBody>;
    const slot = state.rto.slot;
    if (!slot || !slotOpen(slot, now, gameHourMs(slot.at))) return { error: "no_slot_now", status: 409 };
    if (ctx.here.trip) return { error: "in_transit", status: 409 };
    const office = rto(slot.rtoId);
    const kind = slot.kind;
    const passed = score >= TRACK_PASS;
    const attempts = state.rto.attempts + 1;
    if (!passed) {
      return {
        state: notify(
          { ...state, mood: addMood(state.mood, -2, now), rto: { ...state.rto, slot: null, attempts } },
          {
            month,
            kind: "home",
            text: "Inspector: 'Agli baar.' Track pe pair zameen pe. Naya slot book karo (fees phir se).",
          },
        ),
        result: { test: { passed, score } },
      };
    }
    const already = (await vehicleStore(db).get(playerId)).licences.includes(kind);
    return {
      state: notify(
        {
          ...state,
          mood: addMood(state.mood, 8, now),
          rto: { learners: state.rto.learners.filter((l) => l.kind !== kind), slot: null, attempts },
        },
        {
          month,
          kind: "home",
          text: `PASS! ${office?.name ?? "RTO"}: driving licence (${KIND_NAME[kind]}) approved. Smart card speed post se aayega; DigiLocker mein abhi.`,
        },
      ),
      extra: (guard) =>
        already
          ? []
          : [
              db
                .insert(licences)
                .select(
                  sql`select ${playerId}, ${kind}, ${now} where ${guard} and not exists (select 1 from ${licences} where ${licences.playerId} = ${playerId} and ${licences.kind} = ${kind})`,
                ),
            ],
      result: { test: { passed, score } },
    };
  });
}
