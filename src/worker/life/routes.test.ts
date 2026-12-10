import { beforeEach, describe, expect, it } from "vitest";
import { START_OVER_PHRASE } from "../../shared/life";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { createTestDb } from "../db/test-db";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };

let db: Db;
let app: ReturnType<typeof createApp>;
const env = { DEV_LOGIN: "1" } as unknown as Env;

beforeEach(() => {
  db = createTestDb();
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => Date.UTC(2026, 0, 1),
    newId: () => `p${++ids}`,
  });
});

/** Signs in as a dev Player and returns the cookie header for later requests. */
async function signIn(name = "Asha"): Promise<string> {
  const res = await app.request(
    `${BASE}/api/auth/dev-login`,
    { method: "POST", headers: json, body: JSON.stringify({ name }) },
    env,
  );
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  return header.split(";")[0] ?? "";
}

function api(cookie: string | null, method: string, body?: unknown) {
  return app.request(
    `${BASE}/api/life`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

const choices = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };

describe("/api/life", () => {
  it("rejects unauthenticated requests", async () => {
    for (const method of ["GET", "POST", "DELETE"]) {
      expect((await api(null, method, method === "GET" ? undefined : {})).status, method).toBe(401);
    }
  });

  it("is 404 before a Life exists", async () => {
    const cookie = await signIn();
    expect((await api(cookie, "GET")).status).toBe(404);
  });

  it("creates a Life from a Background and returns it", async () => {
    const cookie = await signIn();
    const res = await api(cookie, "POST", choices);
    expect(res.status).toBe(201);
    const life = await res.json();
    expect(life).toMatchObject({
      degreeId: "btech-cse",
      collegeTierId: "tier-1",
      cityId: "delhi",
      areaId: "laxmi-nagar",
      homeKind: "single-room",
      bankBalance: 12000,
      skills: { dsa: 5, backend: 4, databases: 4, debugging: 4 },
    });
    expect(await (await api(cookie, "GET")).json()).toEqual(life);
  });

  it("refuses a second Life for the same Player", async () => {
    const cookie = await signIn();
    await api(cookie, "POST", choices);
    expect((await api(cookie, "POST", { ...choices, degreeId: "bca" })).status).toBe(409);
    expect(await (await api(cookie, "GET")).json()).toMatchObject({ degreeId: "btech-cse" });
  });

  it("lets each Player have their own Life", async () => {
    const asha = await signIn("Asha");
    const ravi = await signIn("Ravi");
    expect((await api(asha, "POST", choices)).status).toBe(201);
    expect((await api(ravi, "POST", { ...choices, degreeId: "bca" })).status).toBe(201);
  });

  it("refuses an area that does not exist", async () => {
    const cookie = await signIn();
    const res = await api(cookie, "POST", { ...choices, areaId: "no-such-area" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown_area" });
  });

  it("refuses an area outside the chosen city", async () => {
    const cookie = await signIn();
    const res = await api(cookie, "POST", { ...choices, cityId: "gurugram" });
    expect(res.status).toBe(400);
    expect((await api(cookie, "GET")).status).toBe(404);
  });

  it("refuses an unknown degree or college tier", async () => {
    const cookie = await signIn();
    expect((await api(cookie, "POST", { ...choices, degreeId: "mba" })).status).toBe(400);
    expect((await api(cookie, "POST", { ...choices, collegeTierId: "tier-9" })).status).toBe(400);
  });

  it("refuses a malformed body", async () => {
    const cookie = await signIn();
    expect((await api(cookie, "POST", { degreeId: "bca" })).status).toBe(400);
  });

  it("erases the Life only with the exact phrase", async () => {
    const cookie = await signIn();
    await api(cookie, "POST", choices);
    expect((await api(cookie, "DELETE")).status).toBe(400);
    expect((await api(cookie, "DELETE", { confirm: "yes" })).status).toBe(400);
    expect((await api(cookie, "DELETE", { confirm: START_OVER_PHRASE.toUpperCase() })).status).toBe(400);
    expect((await api(cookie, "GET")).status).toBe(200);

    expect((await api(cookie, "DELETE", { confirm: START_OVER_PHRASE })).status).toBe(204);
    expect((await api(cookie, "GET")).status).toBe(404);
  });

  it("allows starting a new Life after erasing", async () => {
    const cookie = await signIn();
    await api(cookie, "POST", choices);
    await api(cookie, "DELETE", { confirm: START_OVER_PHRASE });
    expect((await api(cookie, "POST", { ...choices, degreeId: "bootcamp" })).status).toBe(201);
  });
});
