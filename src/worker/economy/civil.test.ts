import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { companies } from "../../shared/companies";
import { CIVIL_EMPLOYER_ID, CIVIL_ROLE_ID, civilCtc, civilOffer } from "../../shared/economy/civil-services";
import { normalizeEconomy } from "../../shared/economy/state";
import { jobHistory, jobs, playerEconomy } from "../db/schema";
import { economyHarness } from "./harness.test-util";

const infosus = companies.find((c) => c.id === "infosus");

async function withOffer(h: ReturnType<typeof economyHarness>) {
  const row = await h.db.select().from(playerEconomy).where(eq(playerEconomy.playerId, "p1")).get();
  const state = normalizeEconomy(row?.state);
  await h.db
    .update(playerEconomy)
    .set({ state: { ...state, civil: civilOffer("IAS", 57, 2026) } })
    .where(eq(playerEconomy.playerId, "p1"));
}

async function giveJob(h: ReturnType<typeof economyHarness>) {
  await h.db.insert(jobs).values({
    playerId: "p1",
    companyId: "infosus",
    roleId: "software-engineer",
    level: "junior",
    title: "Systems Engineer",
    ctc: 400_000,
    workSchedule: infosus?.workSchedule as never,
    startedAt: new Date(h.clock.now - 1),
    startedGameDate: "2027-02-10",
  });
}

describe("/api/economy/civil", () => {
  it("joins only with an offer of appointment", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    expect((await h.post(cookie, "/civil/join")).body.error).toBe("no_offer");
  });

  it("ends the private Job, starts the probationer Job and sends the Player off the map to LBSNAA", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    await giveJob(h);
    await withOffer(h);
    expect((await h.view(cookie)).civil?.stage).toBe("offer");
    const r = await h.post(cookie, "/civil/join");
    expect(r.status).toBe(201);
    expect(r.body.civil?.stage).toBe("training");
    expect(r.body.civil?.atLbsnaa).toBe(true);
    const job = await h.db.select().from(jobs).where(eq(jobs.playerId, "p1")).get();
    expect(job).toMatchObject({
      companyId: CIVIL_EMPLOYER_ID,
      roleId: CIVIL_ROLE_ID,
      level: "intern",
      ctc: civilCtc(),
    });
    const history = await h.db.select().from(jobHistory).where(eq(jobHistory.playerId, "p1")).all();
    expect(history.map((j) => j.companyId)).toEqual(["infosus"]);
    expect(r.body.career.notice).toBeNull();
    // Off the map: away until the course ends, so no travel in Delhi.
    const loc = (await (await h.call(cookie, "GET", "/location")).json()) as { trip: { arrivesAt: number } | null };
    expect(loc.trip?.arrivesAt).toBe(r.body.civil?.trainingUntil);
    const go = await h.call(cookie, "POST", "/travel", { to: { kind: "station", id: "rajiv-chowk" } });
    expect(go.status).toBe(409);
    expect((await h.post(cookie, "/civil/join")).body.error).toBe("no_offer");
  });

  it("posts the officer at Pay Level 10 when the Foundation Course ends", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    await withOffer(h);
    const r = await h.post(cookie, "/civil/join");
    h.clock.now = (r.body.civil?.trainingUntil ?? 0) + 1;
    const v = await h.view(cookie);
    expect(v.civil?.stage).toBe("posted");
    expect(v.civil?.atLbsnaa).toBe(false);
    const job = await h.db.select().from(jobs).where(eq(jobs.playerId, "p1")).get();
    expect(job?.level).toBe("junior");
    expect(job?.title).toContain("SDM");
    expect(v.inbox.some((n) => n.text.includes("LBSNAA"))).toBe(true);
  });

  it("declines the offer and keeps the private Job", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    await giveJob(h);
    await withOffer(h);
    const r = await h.post(cookie, "/civil/decline");
    expect(r.status).toBe(201);
    expect(r.body.civil?.stage).toBe("declined");
    expect((await h.db.select().from(jobs).where(eq(jobs.playerId, "p1")).get())?.companyId).toBe("infosus");
  });
});
