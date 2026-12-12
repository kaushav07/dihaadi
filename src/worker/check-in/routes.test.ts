import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { type CheckInSummary, istDateKey, rosterSeed, workdaysBetween } from "../../shared/attendance";
import { REAL_DAY_MS, startOfGameMonth } from "../../shared/clock";
import type { WorkSchedule } from "../../shared/schema/companies";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { runBatch } from "../db/batch";
import { attendance, attendanceMonths, checkIns, jobs, lives, payslips, upiTxns } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { checkInStore } from "./store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;

/** Game 2027-04-01 00:02, 05:31 IST on the real day `realDay(0)`. */
const START = startOfGameMonth(2027, 4) + 60_000;
/** The IST real day `n` real days after START. */
const realDay = (n: number) => istDateKey(START + n * REAL_DAY_MS);
const SCHEDULE: WorkSchedule = {
  weekOff: { kind: "fixed", days: ["sat", "sun"] },
  shifts: [{ name: "General", start: "10:00", end: "19:00" }],
  shiftRotation: "none",
  breaks: [],
  wfhDays: [],
};
/** Infosus gives 7 casual, 7 sick and 15 earned days a year. */
const INFOSUS = { casual: 7, sick: 7, earned: 15 };

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(() => {
  db = createTestDb();
  now = START;
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => now,
    newId: () => `p${++ids}`,
  });
});

async function signIn(): Promise<string> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name: "Asha" }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  return header.split(";")[0] ?? "";
}

async function createLife(cookie: string) {
  const res = await app.request(
    `${BASE}/api/life`,
    {
      method: "POST",
      headers: { ...json, cookie },
      body: JSON.stringify({ degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" }),
    },
    env,
  );
  expect(res.status).toBe(201);
}

async function giveJob(startedAt: number) {
  await db.insert(jobs).values({
    playerId: "p1",
    companyId: "infosus",
    roleId: "software-engineer",
    level: "junior",
    title: "Systems Engineer",
    ctc: 360_000,
    workSchedule: SCHEDULE,
    startedAt: new Date(startedAt),
    startedGameDate: "2027-04-01",
  });
}

async function checkIn(cookie: string | null) {
  return app.request(`${BASE}/api/check-in`, { method: "POST", headers: cookie ? { cookie } : {} }, env);
}

async function summary(cookie: string): Promise<CheckInSummary> {
  const res = await checkIn(cookie);
  expect(res.status).toBe(200);
  return (await res.json()) as CheckInSummary;
}

const stored = () => db.select().from(attendanceMonths).where(eq(attendanceMonths.playerId, "p1"));

describe("POST /api/check-in", () => {
  it("needs a session and a Life", async () => {
    expect((await checkIn(null)).status).toBe(401);
    const cookie = await signIn();
    expect((await checkIn(cookie)).status).toBe(404);
  });

  it("records one Check-in per real day and loses nothing without a Job", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    const first = await summary(cookie);
    expect(first).toEqual({
      day: realDay(0),
      firstToday: true,
      lastVisit: null,
      daysAway: 0,
      job: null,
      settled: [],
      bankBalance: 12_000,
    });
    now += 3_600_000;
    expect((await summary(cookie)).firstToday).toBe(false);
    now += 3 * REAL_DAY_MS;
    expect(await summary(cookie)).toMatchObject({ day: realDay(3), firstToday: true, lastVisit: realDay(0) });
    expect(await summary(cookie)).toMatchObject({ daysAway: 3 });
    expect(await db.select().from(checkIns)).toHaveLength(2);
    expect(await db.select().from(attendance)).toHaveLength(0);
  });

  it("is idempotent within a moment and writes nothing new", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    await giveJob(START);
    now = START + 6 * 3_600_000;
    const first = await summary(cookie);
    const before = await stored();
    const second = await summary(cookie);
    expect(second.firstToday).toBe(false);
    expect(second.job?.resolved).toEqual({ present: 0, casual: 0, sick: 0, earned: 0, unpaid: 0 });
    expect(second.job?.leaveBalance).toEqual(first.job?.leaveBalance);
    expect(await stored()).toEqual(before);
  });

  it("marks Check-in days present and spends leave on the days away", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    await giveJob(START);
    const first = await summary(cookie);
    expect(first.job).toMatchObject({ companyName: "Infosus", leaveBalance: INFOSUS });

    // Away all of the second real day (IST); back on the third.
    now = START + 2 * REAL_DAY_MS;
    const back = await summary(cookie);
    const workdays = workdaysBetween(SCHEDULE, START, now, rosterSeed("p1"));
    const away = workdays.filter((w) => w.realDay === realDay(1)).length;
    expect(away).toBeGreaterThan(0);
    expect(back.daysAway).toBe(2);
    expect(back.job?.resolved).toEqual({
      present: workdays.length - away,
      casual: Math.min(away, 7),
      earned: Math.min(Math.max(away - 7, 0), 15),
      sick: Math.min(Math.max(away - 22, 0), 7),
      unpaid: Math.max(away - 29, 0),
    });
    const rows = await stored();
    const sum = rows.reduce((n, r) => n + r.present + r.casual + r.sick + r.earned + r.unpaid, 0);
    expect(sum).toBe(workdays.length);
    expect(rows.map((r) => r.month).sort()).toEqual(["2027-04", "2027-05"]);
  });

  it("counts Check-ins made before the first catch-up of a new Job", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    await giveJob(START);
    await db.insert(checkIns).values({ playerId: "p1", day: realDay(0), checkedInAt: new Date(START) });
    now = START + 2 * REAL_DAY_MS;
    const back = await summary(cookie);
    const workdays = workdaysBetween(SCHEDULE, START, now, rosterSeed("p1"));
    const present = workdays.filter((w) => w.realDay !== realDay(1)).length;
    expect(back.job?.resolved.present).toBe(present);
  });

  it("pays In-hand and charges rent at each game month end, once", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    await giveJob(START);
    await summary(cookie);
    // Back three real days later: April, May and June have ended.
    now = START + 3 * REAL_DAY_MS;
    const back = await summary(cookie);
    expect(back.settled.map((s) => s.month)).toEqual(["2027-04", "2027-05", "2027-06"]);
    expect(back.settled.every((s) => s.rent === 9_000)).toBe(true);
    const slips = await db.select().from(payslips).where(eq(payslips.playerId, "p1"));
    expect(slips).toHaveLength(3);
    const april = slips.find((s) => s.month === "2027-04");
    expect(april?.payslip).toMatchObject({ ctc: 360_000, employedDays: 30, unpaidDays: 0 });
    // May had unpaid days: everything after the Leave Balance ran out.
    const may = slips.find((s) => s.month === "2027-05");
    const mayUnpaid = (await stored()).find((r) => r.month === "2027-05")?.unpaid ?? 0;
    expect(may?.payslip?.unpaidDays).toBe(mayUnpaid);
    const expected = 12_000 + back.settled.reduce((n, s) => n + s.inHand - s.rent, 0);
    expect(back.bankBalance).toBe(expected);
    expect((await db.select().from(lives).get())?.bankBalance).toBe(expected);
    // The UPI history has salary and rent as separate rows, month by month.
    const rows = await db.select().from(upiTxns).where(eq(upiTxns.playerId, "p1")).orderBy(upiTxns.id);
    const payDay = rows.filter((r) => /^(Salary credited|Room rent)/.test(r.note));
    expect(payDay.map((r) => r.note)).toEqual([
      "Salary credited: Apr 2027 (Systems Engineer)",
      "Room rent: Apr 2027",
      "Salary credited: May 2027 (Systems Engineer)",
      "Room rent: May 2027",
      "Salary credited: Jun 2027 (Systems Engineer)",
      "Room rent: Jun 2027",
    ]);
    expect(payDay[0]?.amount).toBe(back.settled[0]?.inHand);
    expect(payDay[1]?.amount).toBe(-9_000);
    expect(payDay.at(-1)?.balanceAfter).toBe(expected);

    // Same moment again: nothing more is paid.
    const again = await summary(cookie);
    expect(again.settled).toEqual([]);
    expect((await db.select().from(lives).get())?.bankBalance).toBe(expected);
  });

  it("does not credit a month a racing Check-in already settled", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    const store = checkInStore(db);
    const row = { playerId: "p1", month: "2027-04", companyId: null, title: null, payslip: null };
    const slip = { ...row, inHand: 0, rent: 9_000, balanceAfter: 3_000, settledAt: new Date(now) };
    const settle = () =>
      runBatch(db, [
        store.moveUnlessSettled("p1", "2027-04", 1_000, "Salary credited: Apr 2027"),
        store.moveUnlessSettled("p1", "2027-04", -10_000, "Room rent: Apr 2027"),
        store.insertPayslip(slip),
      ]);
    await settle();
    await settle();
    expect((await db.select().from(lives).get())?.bankBalance).toBe(3_000);
    expect(await db.select().from(payslips)).toHaveLength(1);
  });

  it("goes unpaid once the Leave Balance runs out", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    await giveJob(START);
    await summary(cookie);
    now = START + 5 * REAL_DAY_MS;
    const back = await summary(cookie);
    expect(back.job?.leaveBalance).toEqual({ casual: 0, sick: 0, earned: 0 });
    expect(back.job?.resolved.unpaid).toBeGreaterThan(0);
    const state = await db.select().from(attendance).get();
    expect(state?.processedUntil.getTime()).toBe(now);
    expect(istDateKey(now)).toBe(realDay(5));
  });
});

describe("GET /api/pay", () => {
  const pay = (cookie: string | null) => app.request(`${BASE}/api/pay`, { headers: cookie ? { cookie } : {} }, env);

  it("needs a session and a Life", async () => {
    expect((await pay(null)).status).toBe(401);
    expect((await pay(await signIn())).status).toBe(404);
  });

  it("shows payslips newest first, the rent and the Leave Balance", async () => {
    const cookie = await signIn();
    await createLife(cookie);
    const before = await (await pay(cookie)).json();
    expect(before).toMatchObject({ leave: null, payslips: [], rent: 9_000 });

    await giveJob(START);
    await summary(cookie);
    now = START + 2 * REAL_DAY_MS;
    const back = await summary(cookie);
    const res = await pay(cookie);
    expect(res.status).toBe(200);
    const view = (await res.json()) as {
      bankBalance: number;
      leave: { yearly: unknown; left: unknown };
      payslips: { month: string; companyName: string | null }[];
    };
    expect(view.bankBalance).toBe(back.bankBalance);
    expect(view.leave).toEqual({ yearly: INFOSUS, left: back.job?.leaveBalance });
    expect(view.payslips.map((p) => p.month)).toEqual(["2027-05", "2027-04"]);
    expect(view.payslips[0]?.companyName).toBe("Infosus");
  });
});
