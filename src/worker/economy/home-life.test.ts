import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { gameToReal, weekdayOf } from "../../shared/clock";
import { cookedThing } from "../../shared/cooking";
import { atDelhi, iplSeason } from "../../shared/cricket/ipl";
import { conflictOn, gameWeek, myChores } from "../../shared/economy/flatmates";
import { addGameDays } from "../../shared/jobs/game-time";
import { LICENCE_QUESTIONS } from "../../shared/vehicle";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { licences, lives, playerEconomy, playerItems, upiTxns } from "../db/schema";
import { createTestDb } from "../db/test-db";
import type { EconomyView } from "./view";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
const START = gameToReal({ year: 2027, month: 2, day: 10, hour: 10, minute: 0 });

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
  await call(cookie, "GET", "/economy");
  await setBalance(money);
  return cookie;
}

const setBalance = (n: number) =>
  db.update(lives).set({ bankBalance: n, txnNote: "Test top-up" }).where(eq(lives.playerId, "p1"));
const balance = async () => (await db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.bankBalance ?? 0;

async function view(cookie: string): Promise<EconomyView> {
  return (await (await call(cookie, "GET", "/economy")).json()) as EconomyView;
}

async function post(cookie: string, path: string, body?: unknown) {
  const res = await call(cookie, "POST", `/economy${path}`, body ?? {});
  return { status: res.status, body: (await res.json()) as EconomyView & { error?: string } & Record<string, unknown> };
}

async function storedFlat() {
  const flat = (await db.select().from(playerEconomy).get())?.state.flat;
  if (!flat) throw new Error("no flat");
  return flat;
}

const at = (month: number, day: number, hour: number) => gameToReal({ year: 2027, month, day, hour, minute: 0 });

describe("flatmates", () => {
  it("a shared 3BHK comes with two flatmates and a rota", async () => {
    const cookie = await withLife();
    expect((await post(cookie, "/home/move", { optionId: "3bhk-laxmi-nagar" })).status).toBe(201);
    const v = await view(cookie);
    expect(v.flat?.mates).toHaveLength(2);
    expect(v.flat?.rota).toHaveLength(3);
    expect(v.flat?.myChores).toHaveLength(1);
  });

  it("does your chore once for a lift; the water run is paid back on UPI", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "3bhk-laxmi-nagar" });
    const v = await view(cookie);
    const mine = v.flat?.myChores[0];
    if (!mine) throw new Error("no chore");
    const other = (["dishes", "trash", "water"] as const).find((c) => c !== mine) ?? "trash";
    expect((await post(cookie, "/flat/chore", { chore: other })).body.error).toBe("not_your_chore");
    // Find a week where the water run is ours, to see the money.
    const flat = await storedFlat();
    const week = gameWeek({ year: 2027, month: 2, day: 10 });
    let k = 0;
    while (!myChores(flat, week + k).includes("water")) k++;
    now = addGameDays(START, 7 * k);
    const r = await post(cookie, "/flat/chore", { chore: "water" });
    expect(r.status).toBe(201);
    expect(r.body.inbox.some((n) => n.text.startsWith("Rota done"))).toBe(true);
    expect((await post(cookie, "/flat/chore", { chore: "water" })).status).toBe(409);
    // ₹80 for two cans, ₹27 back from each flatmate on UPI.
    const txns = await db.select().from(upiTxns).where(eq(upiTxns.playerId, "p1"));
    expect(txns.filter((t) => t.note === "Paani ke 2 can (flat)").map((t) => t.amount)).toEqual([-80]);
    expect(txns.filter((t) => t.note.startsWith("UPI from ")).map((t) => t.amount)).toEqual([27, 27]);
  });

  it("a skipped chore shows up when the week ends", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "2bhk-noida-62" });
    now = addGameDays(now, 8);
    const v = await view(cookie);
    expect(v.inbox.some((n) => n.text.startsWith("Rota pe tumhara naam tha"))).toBe(true);
    expect(v.flat?.mates[0]?.bond).toBeLessThan(0);
  });

  it("answers the day's moment once", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "2bhk-noida-62" });
    const flat = await storedFlat();
    let d = 11;
    while (!conflictOn(flat, "p1", `2027-2-${d}`)) d++;
    now = at(2, d, 9);
    const v = await view(cookie);
    const choice = v.flat?.today?.choices.find((c) => c.cost === 0);
    if (!choice) throw new Error("no free choice");
    const r = await post(cookie, "/flat/answer", { choice: choice.id });
    expect(r.status).toBe(201);
    expect(r.body.flat?.today).toBeNull();
    expect((await post(cookie, "/flat/answer", { choice: choice.id })).body.error).toBe("nothing_to_answer");
  });

  it("has no flatmates in a 1RK", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "1rk-munirka" });
    expect((await view(cookie)).flat).toBeNull();
    expect((await post(cookie, "/flat/chore", { chore: "trash" })).body.error).toBe("no_flatmates");
  });
});

describe("cooking at home", () => {
  async function stock(items: string[]) {
    let n = 0;
    for (const itemId of items)
      await db.insert(playerItems).values({
        id: `bag${++n}`,
        playerId: "p1",
        itemId,
        source: "street:kirana",
        availableAt: new Date(now - 1000),
      });
  }

  it("needs a kitchen", async () => {
    const cookie = await withLife();
    expect((await post(cookie, "/kitchen/cook", { dish: "maggi" })).body.error).toBe("no_kitchen");
  });

  it("opens packs into the pantry, and the dish is in the bag when it is ready", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "1rk-munirka" });
    await stock(["atta", "aloo", "maggi"]);
    const r = await post(cookie, "/kitchen/cook", { dish: "aloo-paratha" });
    expect(r.status).toBe(201);
    const cooked = r.body.cooked as { readyAt: number; tier: number };
    expect(cooked.readyAt).toBeGreaterThan(now);
    expect(r.body.kitchen.pantry).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "atta", portions: 24 })]),
    );
    expect(r.body.kitchen.xp).toBe(3);
    const bag = await db.select().from(playerItems).where(eq(playerItems.playerId, "p1"));
    expect(bag.map((b) => b.itemId).sort()).toEqual([`ghar:aloo-paratha:${cooked.tier}`, "maggi"].sort());
    // Not ready yet; then eaten from the bag like anything else.
    const plate = `ghar:aloo-paratha:${cooked.tier}`;
    expect((await call(cookie, "POST", "/shop/eat", { itemId: plate })).status).toBe(404);
    now = cooked.readyAt + 1;
    const ate = await call(cookie, "POST", "/shop/eat", { itemId: plate });
    expect(ate.status).toBe(200);
    expect(cookedThing(plate)?.bhookh).toBeGreaterThan(40);
  });

  it("says what is missing", async () => {
    const cookie = await withLife();
    await post(cookie, "/home/move", { optionId: "1rk-munirka" });
    const r = await post(cookie, "/kitchen/cook", { dish: "dal-chawal" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      error: "missing_ingredients",
      missing: ["arhar-dal", "chawal", "pyaaz", "tamatar"],
    });
  });
});

describe("cricket", () => {
  /** A weekday at `hour` in February 2027. */
  function weekday(hour: number) {
    for (let d = 1; d <= 28; d++) if (![0, 6].includes(weekdayOf(2027, 2, d))) return at(2, d, hour);
    throw new Error("no weekday");
  }

  it("a gully innings in the evening lifts the mood, once a day", async () => {
    const cookie = await withLife();
    now = weekday(11);
    expect((await post(cookie, "/cricket/gully", { score: 70 })).body.error).toBe("kids_not_out");
    now = weekday(17);
    const before = (await view(cookie)).mood.value;
    const r = await post(cookie, "/cricket/gully", { score: 70 });
    expect(r.status).toBe(201);
    expect(r.body.mood.value).toBeGreaterThan(before);
    expect((await post(cookie, "/cricket/gully", { score: 70 })).body.error).toBe("already_played");
  });

  it("watches the league match on the dhaba TV while it is on", async () => {
    const cookie = await withLife();
    const m = iplSeason(2027)[0];
    if (!m) throw new Error("no match");
    now = gameToReal({ year: 2027, month: m.month, day: m.day, hour: 15, minute: 0 });
    expect((await post(cookie, "/cricket/watch")).body.error).toBe("no_match_on");
    now = gameToReal({ year: 2027, month: m.month, day: m.day, hour: 20, minute: 0 });
    expect((await view(cookie)).cricket.live?.id).toBe(m.id);
    expect((await post(cookie, "/cricket/watch")).status).toBe(201);
    expect((await post(cookie, "/cricket/watch")).body.error).toBe("already_watched");
  });

  it("sells a Kotla-style seat for a Delhi home game and lets you in on the day", async () => {
    const cookie = await withLife();
    const home = iplSeason(2027).find(atDelhi);
    const away = iplSeason(2027).find((m) => !atDelhi(m));
    if (!home || !away) throw new Error("no games");
    now = at(3, 1, 10);
    expect((await post(cookie, "/cricket/ticket", { matchId: away.id, stand: "pavilion" })).body.error).toBe(
      "not_in_delhi",
    );
    const before = await balance();
    expect((await post(cookie, "/cricket/ticket", { matchId: home.id, stand: "west-lower" })).status).toBe(201);
    expect(await balance()).toBe(before - 1_750);
    expect((await post(cookie, "/cricket/ticket", { matchId: home.id, stand: "pavilion" })).body.error).toBe(
      "already_have_ticket",
    );
    now = gameToReal({ year: 2027, month: home.month, day: home.day, hour: 20, minute: 0 });
    const r = await post(cookie, "/cricket/attend", { matchId: home.id });
    expect(r.status).toBe(201);
    expect((r.body.attended as { scene: string[] }).scene.length).toBeGreaterThan(4);
    expect((await post(cookie, "/cricket/attend", { matchId: home.id })).body.error).toBe("already_attended");
  });
});

describe("the RTO", () => {
  async function passLearner(cookie: string, kind: "two-wheeler" | "car") {
    const test = (await (await call(cookie, "GET", `/economy/rto/ll/${kind}`)).json()) as {
      questions: { id: string; answer?: number }[];
    };
    expect(test.questions).toHaveLength(10);
    expect(test.questions[0]?.answer).toBeUndefined();
    const answers = Object.fromEntries(
      test.questions.map((q) => [q.id, LICENCE_QUESTIONS.find((x) => x.id === q.id)?.answer ?? 0]),
    );
    return post(cookie, "/rto/ll", { kind, answers });
  }

  it("charges ₹200 for the learner's test, pass or fail", async () => {
    const cookie = await withLife();
    const before = await balance();
    const fail = await post(cookie, "/rto/ll", { kind: "car", answers: {} });
    expect(fail.body.learner).toMatchObject({ passed: false });
    expect(await balance()).toBe(before - 200);
    const pass = await passLearner(cookie, "car");
    expect(pass.body.learner).toMatchObject({ passed: true, right: 10 });
    expect(pass.body.rto.learners[0]).toMatchObject({ kind: "car", status: "waiting" });
    expect((await passLearner(cookie, "car")).body.error).toBe("has_learner");
  });

  it("waits 30 days, books a slot, fails, rebooks, passes into the licences the drive checks", async () => {
    const cookie = await withLife();
    await passLearner(cookie, "two-wheeler");
    const book = { kind: "two-wheeler", rtoId: "sarai-kale-khan", inDays: 1, hour: 9 };
    expect((await post(cookie, "/rto/book", book)).body.error).toBe("learner_wait");
    now = addGameDays(now, 31);
    const before = await balance();
    expect((await post(cookie, "/rto/book", book)).status).toBe(201);
    expect(await balance()).toBe(before - 1_000);
    expect((await post(cookie, "/rto/book", book)).body.error).toBe("has_slot");
    expect((await post(cookie, "/rto/test", { score: 100 })).body.error).toBe("no_slot_now");
    const slot = (await view(cookie)).rto.slot;
    if (!slot) throw new Error("no slot");
    now = slot.at + 1;
    const fail = await post(cookie, "/rto/test", { score: 40 });
    expect(fail.body.test).toMatchObject({ passed: false });
    expect(fail.body.rto.slot).toBeNull();
    expect((await post(cookie, "/rto/book", book)).status).toBe(201);
    now = ((await view(cookie)).rto.slot?.at ?? 0) + 1;
    const pass = await post(cookie, "/rto/test", { score: 100 });
    expect(pass.body.test).toMatchObject({ passed: true });
    expect(pass.body.rto.learners).toEqual([]);
    expect(await db.select().from(licences)).toMatchObject([{ playerId: "p1", kind: "two-wheeler" }]);
    const garage = (await (await call(cookie, "GET", "/vehicle")).json()) as { licences: string[] };
    expect(garage.licences).toEqual(["two-wheeler"]);
    expect((await passLearner(cookie, "two-wheeler")).body.error).toBe("has_licence");
  });
});
