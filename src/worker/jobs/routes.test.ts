import { beforeEach, describe, expect, it } from "vitest";
import { startOfGameMonth } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { atsDecidesAt, atsDecision, offerExpiresAt } from "../../shared/jobs/ats";
import { type JobPosting, POSTINGS_PER_COMPANY, postingsInMonth } from "../../shared/jobs/postings";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { lives } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { closestFirst, MAX_PENDING, POSTINGS_PAGE_SIZE } from "./routes";
import { jobsStore } from "./store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;

const APRIL = { year: 2027, month: 4 };
const HOUR = 3_600_000;
const START = startOfGameMonth(2027, 4) + 60_000;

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

async function signIn(name: string): Promise<string> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  return header.split(";")[0] ?? "";
}

function api(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api/jobs${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined || method === "GET" ? undefined : JSON.stringify(body),
    },
    env,
  );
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

/** Skills of a tier-1 B.Tech CSE Life, which the ATS reads. */
const FRESHER_CV = { skills: { dsa: 5, backend: 4, databases: 4, debugging: 4 }, tenureMonths: 0 };

/** April Postings the first Player (id p1) gets this outcome for. */
function postingsWith(outcome: "offered" | "rejected") {
  return postingsInMonth(APRIL).filter((p) => atsDecision(FRESHER_CV, p.jd, `p1:${p.id}`).outcome === outcome);
}

type Application = { id: string; status: string; decidesAt: string; atsScore: number | null; atsReason: string };

async function signedInWithLife() {
  const cookie = await signIn("Asha");
  await createLife(cookie);
  return cookie;
}

describe("/api/jobs access", () => {
  it("rejects unauthenticated requests", async () => {
    for (const [method, path] of [
      ["GET", "/postings"],
      ["POST", "/applications"],
      ["GET", "/applications"],
      ["POST", "/applications/x/accept"],
      ["GET", "/current"],
    ] as const) {
      expect((await api(null, method, path, {})).status, `${method} ${path}`).toBe(401);
    }
  });

  it("needs a Life", async () => {
    const cookie = await signIn("Asha");
    const res = await api(cookie, "GET", "/postings");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no_life" });
  });
});

describe("GET /postings", () => {
  it("lists this game month's Postings a page at a time", async () => {
    const cookie = await signedInWithLife();
    const res = await api(cookie, "GET", "/postings");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      month: string;
      pages: number;
      postings: { id: string; companyName: string }[];
    };
    expect(body.month).toBe("2027-04");
    expect(body.pages).toBe(Math.ceil(postingsInMonth(APRIL).length / POSTINGS_PAGE_SIZE));
    const ids = new Set(postingsInMonth(APRIL).map((p) => p.id));
    expect(body.postings).toHaveLength(POSTINGS_PAGE_SIZE);
    expect(body.postings.every((p) => ids.has(p.id))).toBe(true);
    expect(body.postings[0]?.companyName).toBeTruthy();
  });

  it("filters by Company", async () => {
    const cookie = await signedInWithLife();
    const body = (await (await api(cookie, "GET", "/postings?company=toggle")).json()) as {
      postings: { companyId: string }[];
    };
    const toggle = companies.find((co) => co.id === "toggle");
    expect(body.postings).toHaveLength(POSTINGS_PER_COMPANY + (toggle?.freshers.length ?? 0));
    expect(body.postings.every((p) => p.companyId === "toggle")).toBe(true);
    expect((await api(cookie, "GET", "/postings?company=nope")).status).toBe(400);
    expect((await api(cookie, "GET", "/postings?page=0")).status).toBe(400);
  });

  it("lists fresher openings on their own, and says which ones the CV meets", async () => {
    const cookie = await signedInWithLife();
    type Page = { postings: { jd: { fresher?: boolean; skills: unknown[] }; youQualify: boolean }[] };
    const fresher = (await (await api(cookie, "GET", "/postings?track=fresher")).json()) as Page;
    expect(fresher.postings.length).toBeGreaterThan(0);
    expect(fresher.postings.every((p) => p.jd.fresher === true)).toBe(true);
    // Open-to-all openings ask for nothing, so every new Player qualifies.
    const open = fresher.postings.filter((p) => p.jd.skills.length === 0);
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((p) => p.youQualify)).toBe(true);
    const experienced = (await (await api(cookie, "GET", "/postings?track=experienced")).json()) as Page;
    expect(experienced.postings.every((p) => p.jd.fresher === undefined)).toBe(true);
    expect((await api(cookie, "GET", "/postings?track=nope")).status).toBe(400);
  });

  it("lists the Postings the CV meets first, across every page", async () => {
    const cookie = await signedInWithLife();
    type Page = { pages: number; postings: { id: string; youQualify: boolean }[] };
    const first = (await (await api(cookie, "GET", "/postings")).json()) as Page;
    const seen: { id: string; youQualify: boolean }[] = [...first.postings];
    for (let page = 2; page <= first.pages; page++) {
      seen.push(...((await (await api(cookie, "GET", `/postings?page=${page}`)).json()) as Page).postings);
    }
    expect(seen).toHaveLength(postingsInMonth(APRIL).length);
    expect(new Set(seen.map((p) => p.id)).size).toBe(seen.length);
    const firstMiss = seen.findIndex((p) => !p.youQualify);
    expect(firstMiss).toBeGreaterThan(0);
    expect(seen.slice(firstMiss).every((p) => !p.youQualify)).toBe(true);
  });

  it("keeps each group's order when putting qualifying Postings first", () => {
    expect(closestFirst([1, 2, 3, 4, 5, 6], (n) => (n % 3 === 0 ? 0 : 1))).toEqual([3, 6, 1, 2, 4, 5]);
  });

  it("lists a near miss before a Posting years out of reach", () => {
    expect(closestFirst(["lead", "trainee", "met"], (p) => ({ lead: 5.5, trainee: 1, met: 0 })[p] ?? 9)).toEqual([
      "met",
      "trainee",
      "lead",
    ]);
  });

  it("opens new Postings the next game month", async () => {
    const cookie = await signedInWithLife();
    now = startOfGameMonth(2027, 5) + 1;
    const body = (await (await api(cookie, "GET", "/postings")).json()) as { month: string };
    expect(body.month).toBe("2027-05");
  });
});

describe("POST /applications", () => {
  it("applies, with the ATS due 3 game days later", async () => {
    const cookie = await signedInWithLife();
    const posting = postingsInMonth(APRIL)[0];
    const res = await api(cookie, "POST", "/applications", { postingId: posting?.id });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Application;
    expect(body.status).toBe("pending");
    expect(new Date(body.decidesAt).getTime()).toBe(atsDecidesAt(START));
    const listed = (await (await api(cookie, "GET", `/postings?company=${posting?.companyId}`)).json()) as {
      postings: { id: string; applicationStatus: string | null }[];
    };
    expect(listed.postings.find((p) => p.id === posting?.id)?.applicationStatus).toBe("pending");
  });

  it("refuses applying twice to one Posting", async () => {
    const cookie = await signedInWithLife();
    const postingId = postingsInMonth(APRIL)[0]?.id;
    expect((await api(cookie, "POST", "/applications", { postingId })).status).toBe(201);
    const again = await api(cookie, "POST", "/applications", { postingId });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_applied" });
  });

  it("refuses unknown and closed Postings", async () => {
    const cookie = await signedInWithLife();
    expect((await api(cookie, "POST", "/applications", { postingId: "nope.2027-04.0" })).status).toBe(404);
    const lastMonth = postingsInMonth({ year: 2027, month: 3 })[0]?.id;
    expect((await api(cookie, "POST", "/applications", { postingId: lastMonth })).status).toBe(410);
    expect((await api(cookie, "POST", "/applications", {})).status).toBe(400);
  });

  it(`allows at most ${MAX_PENDING} pending applications`, async () => {
    const cookie = await signedInWithLife();
    const postings = postingsInMonth(APRIL);
    for (const p of postings.slice(0, MAX_PENDING)) {
      expect((await api(cookie, "POST", "/applications", { postingId: p.id })).status).toBe(201);
    }
    const res = await api(cookie, "POST", "/applications", { postingId: postings[MAX_PENDING]?.id });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too_many_pending" });
  });

  it(`keeps the ${MAX_PENDING} cap in the insert itself, so simultaneous applications cannot pass it`, async () => {
    await signedInWithLife();
    const playerId = (await db.select().from(lives).get())?.playerId ?? "";
    const postings = postingsInMonth(APRIL);
    const store = jobsStore(db);
    const apply = (i: number) =>
      store.apply(
        {
          id: `a${i}`,
          playerId,
          posting: postings[i] as JobPosting,
          appliedAt: new Date(now),
          decidesAt: new Date(atsDecidesAt(now)),
        },
        MAX_PENDING,
      );
    // No count asked first, as when racing requests all counted too few: the insert alone stops at the cap.
    const results = [];
    for (let i = 0; i < MAX_PENDING + 3; i++) results.push(await apply(i));
    expect(results.filter((r) => r === "applied")).toHaveLength(MAX_PENDING);
    expect(results.slice(MAX_PENDING)).toEqual(["too_many_pending", "too_many_pending", "too_many_pending"]);
    expect(await apply(0)).toBe("already_applied");
    expect(await store.pendingCount(playerId)).toBe(MAX_PENDING);
  });

  it("still says already_applied for a Posting applied to before, not too_many_pending", async () => {
    const cookie = await signedInWithLife();
    const [first] = postingsInMonth(APRIL);
    expect((await api(cookie, "POST", "/applications", { postingId: first?.id })).status).toBe(201);
    const again = await api(cookie, "POST", "/applications", { postingId: first?.id });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_applied" });
  });
});

describe("ATS decisions", () => {
  it("stay pending until due, then resolve lazily on read", async () => {
    const cookie = await signedInWithLife();
    const offered = postingsWith("offered")[0];
    const rejected = postingsWith("rejected")[0];
    expect(offered && rejected).toBeTruthy();
    await api(cookie, "POST", "/applications", { postingId: offered?.id });
    now += HOUR;
    await api(cookie, "POST", "/applications", { postingId: rejected?.id });

    const list = async () =>
      ((await (await api(cookie, "GET", "/applications")).json()) as { applications: Application[] }).applications;

    now = atsDecidesAt(START) - 1;
    expect((await list()).map((a) => a.status)).toEqual(["pending", "pending"]);

    now = atsDecidesAt(START);
    expect((await list()).map((a) => a.status)).toEqual(["pending", "offered"]);

    now = atsDecidesAt(START + HOUR);
    const [second, first] = await list();
    expect(first?.status).toBe("offered");
    expect(first?.atsScore).toBe(100);
    expect(second?.status).toBe("rejected");
    expect(second?.atsReason).toMatch(/^Score \d+\/100\./);
  });

  it("expires an Offer that is not accepted in time", async () => {
    const cookie = await signedInWithLife();
    await api(cookie, "POST", "/applications", { postingId: postingsWith("offered")[0]?.id });
    now = offerExpiresAt(atsDecidesAt(START));
    const body = (await (await api(cookie, "GET", "/applications")).json()) as { applications: Application[] };
    expect(body.applications[0]?.status).toBe("expired");
  });
});

describe("POST /applications/:id/accept", () => {
  it("only accepts an Offer", async () => {
    const cookie = await signedInWithLife();
    const pending = (await (
      await api(cookie, "POST", "/applications", { postingId: postingsWith("rejected")[0]?.id })
    ).json()) as Application;
    const notYet = await api(cookie, "POST", `/applications/${pending.id}/accept`);
    expect(notYet.status).toBe(409);
    expect(await notYet.json()).toEqual({ error: "not_offered", status: "pending" });

    now = atsDecidesAt(START);
    const rejected = await api(cookie, "POST", `/applications/${pending.id}/accept`);
    expect(await rejected.json()).toEqual({ error: "not_offered", status: "rejected" });
    expect((await api(cookie, "POST", "/applications/nope/accept")).status).toBe(404);
  });

  it("creates the Job, and only one at a time", async () => {
    const cookie = await signedInWithLife();
    const [first, second] = postingsWith("offered");
    expect(second).toBeDefined();
    const a = (await (await api(cookie, "POST", "/applications", { postingId: first?.id })).json()) as Application;
    const b = (await (await api(cookie, "POST", "/applications", { postingId: second?.id })).json()) as Application;
    expect((await (await api(cookie, "GET", "/current")).json()) as unknown).toEqual({ job: null });

    now = atsDecidesAt(START);
    const res = await api(cookie, "POST", `/applications/${a.id}/accept`);
    expect(res.status).toBe(201);
    const { job } = (await res.json()) as { job: Record<string, unknown> };
    expect(job).toMatchObject({
      companyId: first?.companyId,
      roleId: "software-engineer",
      level: first?.jd.level,
      title: first?.jd.title,
      ctc: first?.jd.ctc,
      startedGameDate: "2027-04-04",
    });
    expect(job.workSchedule).toEqual(companies.find((c) => c.id === first?.companyId)?.workSchedule);
    expect(((await (await api(cookie, "GET", "/current")).json()) as { job: unknown }).job).toEqual(job);

    const another = await api(cookie, "POST", `/applications/${b.id}/accept`);
    expect(another.status).toBe(409);
    expect(await another.json()).toEqual({ error: "already_employed" });

    const statuses = ((await (await api(cookie, "GET", "/applications")).json()) as { applications: Application[] })
      .applications;
    expect(statuses.find((x) => x.id === a.id)?.status).toBe("accepted");
    expect(statuses.find((x) => x.id === b.id)?.status).toBe("offered");
  });
});
