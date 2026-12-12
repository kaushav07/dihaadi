import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal, REAL_DAY_MS } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { interviewQuestions } from "../../shared/economy/career";
import { callOn, SEND_OFF } from "../../shared/economy/family";
import { HOUSING_OPTIONS, moveInCost } from "../../shared/economy/housing";
import { gameDateKey } from "../../shared/jobs/game-time";
import { finalSettlement, monthLabel } from "../../shared/pay-day";
import { streetEventAt } from "../../shared/seasons/events";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { jobs, lives, payslips, upiTxns } from "../db/schema";
import { createTestDb } from "../db/test-db";
import type { EconomyView } from "./view";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = gameToReal({ year: 2027, month: 2, day: 10, hour: 10, minute: 0 });
const infosus = companies.find((c) => c.id === "infosus");
if (!infosus) throw new Error("infosus missing");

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

function call(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

async function withLife(money = 100_000): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  // The first look at the economy brings the family's send-off; tests start from a set balance after it.
  await call(cookie, "GET", "/economy");
  await setBalance(money);
  return cookie;
}

const setBalance = (n: number) =>
  db.update(lives).set({ bankBalance: n, txnNote: "Test top-up" }).where(eq(lives.playerId, "p1"));
const balance = async () => (await db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.bankBalance ?? 0;

async function view(cookie: string): Promise<EconomyView> {
  const res = await call(cookie, "GET", "/economy");
  expect(res.status).toBe(200);
  return (await res.json()) as EconomyView;
}

async function post(cookie: string, path: string, body?: unknown) {
  const res = await call(cookie, "POST", `/economy${path}`, body ?? {});
  return { status: res.status, body: (await res.json()) as EconomyView & { error?: string } & Record<string, unknown> };
}

async function giveJob(level = "junior", ctc = 400_000, roleId = "software-engineer") {
  await db.insert(jobs).values({
    playerId: "p1",
    companyId: "infosus",
    roleId,
    level,
    title: "Systems Engineer",
    ctc,
    workSchedule: infosus?.workSchedule as never,
    startedAt: new Date(now),
    startedGameDate: "2027-02-10",
  });
}

/** Moves the World Clock on by whole game months (one real day each). */
const months = (n: number) => {
  now += n * REAL_DAY_MS;
};

describe("/api/economy", () => {
  it("needs a signed-in Player with a Life", async () => {
    expect((await call(null, "GET", "/economy")).status).toBe(401);
  });

  it("shows money, home options, power and net worth", async () => {
    const cookie = await withLife();
    const v = await view(cookie);
    expect(v.balance).toBe(100_000);
    expect(v.netWorth.total).toBe(100_000);
    expect(v.home.lease).toBeNull();
    expect(v.home.options.length).toBeGreaterThan(5);
    expect(v.mood.value).toBe(60);
    expect(typeof v.power.cut).toBe("boolean");
  });

  it("moves into a 1RK: broker, deposit, first rent, and a new home Area", async () => {
    const cookie = await withLife();
    const r = await post(cookie, "/home/move", { optionId: "1rk-noida-15" });
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(100_000 - 44_000);
    expect(r.body.home.lease?.areaId).toBe("noida-sector-15");
    expect(r.body.netWorth.deposit).toBe(22_000);
    const life = await db.select().from(lives).where(eq(lives.playerId, "p1")).get();
    expect(life).toMatchObject({ cityId: "noida", areaId: "noida-sector-15" });
    const upi = (await (await call(cookie, "GET", "/economy/upi")).json()) as {
      txns: { amount: number; note: string }[];
    };
    expect(upi.txns.slice(0, 3).map((t) => t.note)).toEqual([
      "First month's rent",
      "Security deposit",
      "Broker fee (one month's rent)",
    ]);
    expect((await post(cookie, "/home/move", { optionId: "1rk-noida-15" })).status).toBe(409);
  });

  it("refuses a move it cannot afford, changing nothing", async () => {
    const cookie = await withLife(10_000);
    const r = await post(cookie, "/home/move", { optionId: "2bhk-sushant-lok" });
    expect(r.status).toBe(402);
    expect(await balance()).toBe(10_000);
    expect((await view(cookie)).home.lease).toBeNull();
  });

  it("settles a month lazily: bills and next month's rent, once", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "1rk-noida-15" });
    const before = await balance();
    months(1);
    const v = await view(cookie);
    const paid = before - v.balance;
    expect(paid).toBeGreaterThan(11_000);
    expect(v.inbox.some((n) => n.kind === "bills")).toBe(true);
    expect((await view(cookie)).balance).toBe(v.balance);
  });

  it("warns, then evicts after three missed rents", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "1rk-noida-15" });
    await setBalance(0);
    months(1);
    expect((await view(cookie)).home.status).toBe("warning");
    months(1);
    expect((await view(cookie)).home.status).toBe("final-notice");
    months(1);
    const v = await view(cookie);
    expect(v.home.lease).toBeNull();
    expect(v.inbox.some((n) => n.text.startsWith("Evicted"))).toBe(true);
  });

  it("books and breaks an FD, runs a SIP and redeems it", async () => {
    const cookie = await withLife();
    expect((await post(cookie, "/fd", { amount: 20_000, term: 12 })).status).toBe(201);
    let v = await view(cookie);
    expect(v.savings.fds).toHaveLength(1);
    expect(v.netWorth.total).toBe(100_000);
    const id = v.savings.fds[0]?.id ?? "";
    expect((await call(cookie, "POST", `/economy/fd/${id}/break`)).status).toBe(201);
    expect(await balance()).toBe(100_000);

    expect((await post(cookie, "/sip", { monthly: 100 })).status).toBe(409);
    expect((await post(cookie, "/sip", { monthly: 5_000 })).status).toBe(201);
    months(2);
    v = await view(cookie);
    expect(v.savings.sip?.invested).toBe(10_000);
    expect(v.balance).toBe(90_000);
    const r = await post(cookie, "/sip/redeem");
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(90_000 + (v.savings.sip?.value ?? 0));
  });

  it("gives every FD its own id, so breaking one never takes another with it", async () => {
    const cookie = await withLife();
    expect((await post(cookie, "/fd", { amount: 10_000, term: 12 })).status).toBe(201);
    expect((await post(cookie, "/fd", { amount: 20_000, term: 12 })).status).toBe(201);
    const first = (await view(cookie)).savings.fds[0]?.id ?? "";
    expect((await call(cookie, "POST", `/economy/fd/${first}/break`)).status).toBe(201);
    // Same month, same count and same amount as the one still open.
    expect((await post(cookie, "/fd", { amount: 20_000, term: 12 })).status).toBe(201);
    const fds = (await view(cookie)).savings.fds;
    expect(new Set(fds.map((f) => f.id)).size).toBe(2);
    expect((await call(cookie, "POST", `/economy/fd/${fds[1]?.id}/break`)).status).toBe(201);
    expect((await view(cookie)).savings.fds).toHaveLength(1);
    expect(await balance()).toBe(80_000);
  });

  it("lets only one of two simultaneous spends through when money covers one", async () => {
    const cookie = await withLife(30_000);
    const [a, b] = await Promise.all([
      post(cookie, "/fd", { amount: 20_000, term: 6 }),
      post(cookie, "/fd", { amount: 20_000, term: 6 }),
    ]);
    expect([a.status, b.status].filter((s) => s === 201)).toHaveLength(1);
    expect(await balance()).toBe(10_000);
  });

  it("credit card: needs a job; buys a phone on EMI; bills, minimum due and payment", async () => {
    const cookie = await withLife();
    expect((await post(cookie, "/card/apply")).status).toBe(409);
    await giveJob();
    const applied = await post(cookie, "/card/apply");
    expect(applied.status).toBe(201);
    expect(applied.body.card?.limit).toBe(50_000);
    const bought = await post(cookie, "/buy", { itemId: "phone", pay: "emi", months: 12 });
    expect(bought.status).toBe(201);
    expect(bought.body.balance).toBe(100_000);
    expect(bought.body.appliances.gadgets).toContain("phone");
    const upi = (await (await call(cookie, "GET", "/economy/upi")).json()) as {
      txns: { amount: number; note: string; card: boolean; balanceAfter: number }[];
    };
    // One card-flagged history line; the bank balance is untouched.
    expect(upi.txns[0]).toMatchObject({ card: true, balanceAfter: 100_000 });
    expect(upi.txns[0]?.note).toMatch(/^EMI shuru: .+ \(₹[\d,]+\/month × 12\)$/);
    expect(upi.txns.filter((t) => t.note.startsWith("EMI shuru"))).toHaveLength(1);
    months(1);
    const v = await view(cookie);
    expect(v.card?.billed).toBeGreaterThan(2_000);
    const due = v.card?.payable ?? 0;
    const paid = await post(cookie, "/card/pay", { amount: due });
    expect(paid.status).toBe(201);
    expect(paid.body.card?.payable).toBe(0);
  });

  it("offers a tanker in a flat whenever water is short, April to July, once a month", async () => {
    const cookie = await withLife();
    const flat = HOUSING_OPTIONS.find((o) => o.kind === "1rk");
    if (!flat) throw new Error("no 1RK");
    expect((await post(cookie, "/home/move", { optionId: flat.id })).status).toBe(201);
    await setBalance(100_000);
    // February and March: taps run.
    expect((await view(cookie)).home.tanker).toBeNull();
    expect((await post(cookie, "/home/tanker")).status).toBe(409);
    for (const month of ["April", "May", "June", "July"]) {
      months(1);
      if (month === "April") months(1); // February to April
      expect((await view(cookie)).home.tanker, month).toBeGreaterThan(0);
      expect((await post(cookie, "/home/tanker")).status, month).toBe(201);
      expect((await view(cookie)).home.tanker, month).toBeNull();
    }
    months(1); // August: the monsoon is in.
    expect((await view(cookie)).home.tanker).toBeNull();
  });

  it("buys an inverter by UPI and shows its battery", async () => {
    const cookie = await withLife();
    const r = await post(cookie, "/buy", { itemId: "inverter", pay: "upi" });
    expect(r.status).toBe(201);
    expect(r.body.power.inverter).toBe(100);
    expect((await post(cookie, "/buy", { itemId: "inverter", pay: "upi" })).status).toBe(409);
  });

  it("appraisal in April raises the CTC", async () => {
    const cookie = await withLife();
    await giveJob();
    await view(cookie);
    months(2); // into April
    const v = await view(cookie);
    expect(v.career.lastAppraisal?.month).toBe("2027-04");
    expect(v.career.job?.ctc).toBe(v.career.lastAppraisal?.newCtc);
    expect(v.career.job?.ctc).toBeGreaterThan(400_000);
  });

  it("resigns, serves notice, and leaves the job", async () => {
    const cookie = await withLife();
    await giveJob();
    const r = await post(cookie, "/career/resign");
    expect(r.status).toBe(201);
    expect(r.body.career.notice).not.toBeNull();
    months(4);
    const v = await view(cookie);
    expect(v.career.job).toBeNull();
    expect(v.career.notice).toBeNull();
  });

  it("pays the old Job's final settlement, pro rata, when the notice ends", async () => {
    const cookie = await withLife();
    await giveJob("junior", 600_000);
    const r = await post(cookie, "/career/resign");
    const endsAt = r.body.career.notice?.endsAt ?? 0;
    now = endsAt + 1;
    await view(cookie);
    const expected = finalSettlement(
      {
        companyId: "infosus",
        title: "Systems Engineer",
        ctc: 600_000,
        level: "junior",
        variablePayPercent: infosus?.variablePayPercent ?? 0,
        startedGameDate: "2027-02-10",
      },
      gameDateKey(endsAt),
    );
    const rows = await db.select().from(upiTxns).where(eq(upiTxns.playerId, "p1"));
    const settled = rows.filter((t) => t.note.startsWith("Final settlement: "));
    expect(expected?.inHand).toBeGreaterThan(0);
    expect(settled).toHaveLength(1);
    expect(settled[0]?.amount).toBe(expected?.inHand);
    expect(settled[0]?.note).toBe(
      `Final settlement: ${infosus?.name} (${expected?.days} days of ${monthLabel(expected?.month ?? "")})`,
    );
    // Once only.
    await view(cookie);
    const again = await db.select().from(upiTxns).where(eq(upiTxns.playerId, "p1"));
    expect(again.filter((t) => t.note.startsWith("Final settlement: "))).toHaveLength(settled.length);
  });

  it("pays no final settlement for a month pay day already paid the old Job in full", async () => {
    const cookie = await withLife();
    await giveJob("junior", 600_000);
    const r = await post(cookie, "/career/resign");
    const endsAt = r.body.career.notice?.endsAt ?? 0;
    await db.insert(payslips).values({
      playerId: "p1",
      month: gameDateKey(endsAt).slice(0, 7),
      companyId: "infosus",
      title: "Systems Engineer",
      payslip: null,
      inHand: 40_000,
      rent: 0,
      balanceAfter: 0,
      settledAt: new Date(now),
    });
    now = endsAt + 1;
    await view(cookie);
    const rows = await db.select().from(upiTxns).where(eq(upiTxns.playerId, "p1"));
    expect(rows.filter((t) => t.note.startsWith("Final settlement: "))).toHaveLength(0);
  });

  it("interviews on KaamDhanda and joins with a hike", async () => {
    const cookie = await withLife();
    const list = (await (await call(cookie, "GET", "/economy/career/openings")).json()) as {
      openings: { id: string; stretch: boolean; companyId: string }[];
    };
    const opening = list.openings.find((o) => !o.stretch) ?? list.openings[0];
    if (!opening) throw new Error("no openings");
    const answers = interviewQuestions("p1", opening.id).map((q) => q.answer);
    const r = await post(cookie, "/career/interview", { openingId: opening.id, answers });
    expect(r.status).toBe(201);
    expect((r.body.interview as { correct: number }).correct).toBe(5);
    expect(r.body.career.offer?.companyId).toBe(opening.companyId);
    expect((await post(cookie, "/career/interview", { openingId: opening.id, answers })).status).toBe(409);
    const joined = await post(cookie, "/career/accept");
    expect(joined.status).toBe(201);
    expect(joined.body.career.job?.companyId).toBe(opening.companyId);
  });

  it("a support-desk fresher who switches on KaamDhanda joins the new Company as an engineer", async () => {
    const cookie = await withLife();
    await giveJob("junior", 250_000, "bpo-support");
    const list = (await (await call(cookie, "GET", "/economy/career/openings")).json()) as {
      openings: { id: string; stretch: boolean; companyId: string }[];
    };
    const opening = list.openings.find((o) => o.companyId !== "infosus");
    if (!opening) throw new Error("no openings elsewhere");
    const answers = interviewQuestions("p1", opening.id).map((q) => q.answer);
    expect((await post(cookie, "/career/interview", { openingId: opening.id, answers })).status).toBe(201);
    const accepted = await post(cookie, "/career/accept");
    expect(accepted.status).toBe(201);
    now = (accepted.body.career.notice?.endsAt ?? 0) + 1;
    await view(cookie);
    const job = await db.select().from(jobs).where(eq(jobs.playerId, "p1")).get();
    expect(job?.companyId).toBe(opening.companyId);
    expect(job?.roleId).toBe("software-engineer");
  });

  it("boss events come and the answer moves mood", async () => {
    const cookie = await withLife();
    await giveJob();
    let boss = (await view(cookie)).career.boss;
    for (let i = 0; i < 24 && !boss; i++) {
      months(1);
      boss = (await view(cookie)).career.boss;
    }
    if (!boss) throw new Error("no boss event in two years");
    const choice = boss.choices.find((c) => c.mood > 0);
    const r = await post(cookie, "/career/boss", { choice: choice?.id });
    expect(r.status).toBe(201);
    expect(r.body.career.boss).toBeNull();
    expect(r.body.mood.value).toBeGreaterThan(60);
  });

  it("family: sends ₹15,000 once on the first day, enough to move into the cheapest PG", async () => {
    const res = await call(null, "POST", "/auth/dev-login", { name: "Asha" });
    const cookie =
      (res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "").split(";")[0] ?? "";
    const life = { degreeId: "bca", collegeTierId: "tier-3", cityId: "delhi", areaId: "laxmi-nagar" };
    expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
    const start = await balance();
    await view(cookie);
    expect(await balance()).toBe(start + SEND_OFF);
    await view(cookie);
    expect(await balance()).toBe(start + SEND_OFF);
    const cheapest = Math.min(...HOUSING_OPTIONS.filter((o) => o.kind === "pg").map((o) => moveInCost(o).total));
    expect(start + SEND_OFF).toBeGreaterThanOrEqual(cheapest);
  });

  it("family: picks up a ringing call, sends money home", async () => {
    const cookie = await withLife();
    let ring: number | null = null;
    for (let d = 10; d <= 28 && ring === null; d++) {
      const c = callOn("p1", { year: 2027, month: 2, day: d });
      if (c) ring = gameToReal({ year: 2027, month: 2, day: d, hour: c.from, minute: 15 });
    }
    if (ring === null) throw new Error("no call this month");
    now = ring;
    const v = await view(cookie);
    expect(v.family.ringing).not.toBeNull();
    const r = await post(cookie, "/family/answer", { reply: "m-ate" });
    expect(r.status).toBe(201);
    expect(r.body.mood.value).toBe(66);
    // Answered: it no longer rings, even for a fresh read after a reload.
    expect((await view(cookie)).family.ringing).toBeNull();
    expect((await post(cookie, "/family/answer", { reply: "m-ate" })).status).toBe(409);
    expect((await post(cookie, "/family/send", { amount: 777 })).status).toBe(409);
    const sent = await post(cookie, "/family/send", { amount: 2_000 });
    expect(sent.body.family.sentHome).toBe(2_000);
    expect(sent.body.balance).toBe(98_000);
  });

  it("the payslips show the leased home's rent, not the single room's", async () => {
    const cookie = await withLife();
    const before = (await (await call(cookie, "GET", "/pay")).json()) as { rent: number; leased: boolean };
    expect(before.leased).toBe(false);
    await post(cookie, "/home/move", { optionId: "pg-laxmi-nagar" });
    const after = (await (await call(cookie, "GET", "/pay")).json()) as { rent: number; leased: boolean };
    expect(after).toMatchObject({ rent: 8_500, leased: true });
  });

  it("the check-in stops charging single-room rent once a lease starts", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "pg-laxmi-nagar" });
    const after = await balance();
    months(1);
    const res = await app.request(`${BASE}/api/check-in`, { method: "POST", headers: { cookie } }, env);
    const summary = (await res.json()) as { settled: { rent: number }[] };
    expect(summary.settled.at(-1)?.rent).toBe(0);
    expect(after).toBe(100_000 - 8_500 * 2);
  });
});

describe("mood from street events", () => {
  /** The first wedding-season hour with a baraat in the Laxmi Nagar street. */
  function baraatHour(): number {
    for (let day = 1; day <= 28; day++)
      for (let hour = 17; hour < 23; hour++) {
        const d = { year: 2027, month: 2, day };
        if (streetEventAt("area:laxmi-nagar", d, hour)?.id === "baraat") return gameToReal({ ...d, hour, minute: 10 });
      }
    throw new Error("no baraat in February");
  }

  it("a baraat dance where one is really on makes the mood Mast, once a day", async () => {
    const cookie = await withLife();
    now = baraatHour();
    const r = await post(cookie, "/mood/event", { event: "baraat" });
    expect(r.status).toBe(201);
    expect(r.body.mood).toMatchObject({ badge: { label: "Mast" }, workFactor: 1.05 });
    expect((await post(cookie, "/mood/event", { event: "baraat" })).status).toBe(409);
    const got = (await (await call(cookie, "GET", "/economy/mood")).json()) as { mood: { value: number } };
    expect(got.mood.value).toBeGreaterThanOrEqual(80);
  });

  it("refuses an event that is not on here", async () => {
    const cookie = await withLife();
    now = gameToReal({ year: 2027, month: 2, day: 10, hour: 3, minute: 0 });
    const r = await post(cookie, "/mood/event", { event: "baraat" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "no_event_here" });
    expect((await post(cookie, "/mood/event", { event: "party" })).status).toBe(404);
  });

  it("lifts the mood a little for petting a dog, once per animal per game day", async () => {
    const cookie = await withLife();
    now = gameToReal({ year: 2027, month: 2, day: 10, hour: 10, minute: 0 });
    const mood = async () =>
      ((await (await call(cookie, "GET", "/economy/mood")).json()) as { mood: { value: number } }).mood.value;
    const before = await mood();
    const r = await post(cookie, "/mood/animal", { animal: "dog", act: "pet", n: 0 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ animal: { animal: "dog", act: "pet", delta: 2 } });
    expect(await mood()).toBe(before + 2);
    // The same dog again today: nothing more.
    expect((await post(cookie, "/mood/animal", { animal: "dog", act: "pet", n: 0 })).status).toBe(409);
    // Another animal, a cow fed: its own lift.
    expect((await post(cookie, "/mood/animal", { animal: "cow", act: "feed", n: 0 })).status).toBe(201);
    expect(await mood()).toBe(before + 5);
    // A cat cannot be fed for mood; that line promises none.
    expect((await post(cookie, "/mood/animal", { animal: "cat", act: "feed", n: 0 })).status).toBe(409);
    // Next game day, the same dog is happy to see you again.
    now = gameToReal({ year: 2027, month: 2, day: 11, hour: 10, minute: 0 });
    expect((await post(cookie, "/mood/animal", { animal: "dog", act: "pet", n: 0 })).status).toBe(201);
  });
});
