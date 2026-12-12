import { describe, expect, it } from "vitest";
import { companies } from "../../shared/companies";
import { housingOption, newLease } from "../../shared/economy/housing";
import { countMilestone, newEconomy } from "../../shared/economy/state";
import { addGameDays } from "../../shared/jobs/game-time";
import { attendanceMonths, collectionStamps, friendships, jobs, playerEconomy } from "../db/schema";
import { socialKit } from "../friends/test-kit";
import { storyHome } from "./facts";

describe("/api/story", () => {
  it("needs a signed-in Player", async () => {
    expect((await socialKit().call("GET", "/story", undefined, false)).status).toBe(401);
  });

  it("tells chapter 1 in the Player's own room, area and rent", async () => {
    const k = socialKit();
    await k.withLife("gurugram", "gurugram-dlf-phase-3");
    const { body } = await k.call("GET", "/story");
    const current = body.current as { title: string; where: string; scene: { who: string; text: string }[] };
    expect(current.title).toBe("DLF Phase 3 ka kamra");
    expect(current.where).toBe("DLF Phase 3");
    const words = JSON.stringify(current);
    expect(words).toContain("₹12,000");
    expect(words).not.toMatch(/Sector 62|PG|\{(area|home|landlord|rent)\}/);
    expect((body.chapters as { title: string }[])[0]?.title).toBe("DLF Phase 3 ka kamra");
  });

  it("follows a move: a PG in Laxmi Nagar is told as one", async () => {
    const k = socialKit();
    await k.withLife();
    const pg = housingOption("pg-laxmi-nagar");
    if (!pg) throw new Error("no pg");
    await k.db
      .insert(playerEconomy)
      .values({ playerId: await k.playerId(), state: { ...newEconomy(), lease: newLease(pg, "2027-04") }, rev: "r1" });
    const current = (await k.call("GET", "/story")).body.current as { title: string; scene: { who: string }[] };
    expect(current.title).toBe("Laxmi Nagar ka PG");
    expect(current.scene[0]?.who).toBe("PG Aunty");
    expect(JSON.stringify(current)).toContain(`₹${pg.rent.toLocaleString("en-IN")}`);
  });

  it("starts at chapter 1", async () => {
    const k = socialKit();
    await k.withLife();
    const { body } = await k.call("GET", "/story");
    expect((body.chapters as unknown[]).length).toBe(12);
    expect(body.current).toMatchObject({ n: 1, met: false, progress: [{ have: 0, need: 1 }] });
    expect((await k.call("POST", "/story/claim")).body).toMatchObject({ error: "not_yet" });
  });

  it("opens the next chapter once the goal is met and claimed, paying once", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(friendships).values({ playerId: id, friendId: "bunty", points: 5, daily: {} });
    const before = await k.balance();
    const res = await k.call("POST", "/story/claim");
    expect(res.body).toMatchObject({ chapter: 1, reward: 200, bankBalance: before + 200 });
    const { body } = await k.call("GET", "/story");
    expect(body.current).toMatchObject({ n: 2, met: false });
    expect((body.chapters as { done: boolean }[])[0]?.done).toBe(true);
  });

  it("gates on days worked, places and dishes from other systems", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(attendanceMonths).values({ playerId: id, month: "2027-04", present: 41 });
    await k.db.insert(collectionStamps).values([
      { playerId: id, kind: "place", itemId: "hub:cyber-city", at: new Date(0) },
      { playerId: id, kind: "dish", itemId: "parathe", at: new Date(0) },
    ]);
    const { body } = await k.call("GET", "/story");
    expect(body.facts).toMatchObject({ daysWorked: 41, placesVisited: 1, dishesEaten: 1, cyberCityVisits: 1 });
  });

  it("reads appraisals, promotions and home moves from the economy", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    expect((await k.call("GET", "/story")).body.facts).toMatchObject({ appraisals: 0, houseMoves: 0, promotions: 0 });
    const pg = housingOption("pg-laxmi-nagar");
    if (!pg) throw new Error("no pg");
    const state = countMilestone(
      countMilestone({ ...newEconomy(), lease: newLease(pg, "2027-04") }, "appraisals"),
      "promotions",
    );
    await k.db.insert(playerEconomy).values({ playerId: id, state, rev: "r1" });
    const { body } = await k.call("GET", "/story");
    expect(body.facts).toMatchObject({ appraisals: 1, houseMoves: 1, promotions: 1 });
  });

  it("counts big buys, weddings, family visits and days in Delhi, and names the company", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    const m = newEconomy().milestones;
    await k.db.insert(playerEconomy).values({
      playerId: id,
      state: { ...newEconomy(), milestones: { ...m, bigBuys: 1, weddings: 2, visits: 1 } },
      rev: "r1",
    });
    await k.db.insert(jobs).values({
      playerId: id,
      companyId: "infosus",
      roleId: "sde",
      level: "L1",
      title: "Software Engineer",
      ctc: 600_000,
      workSchedule: companies.find((c) => c.id === "infosus")?.workSchedule as never,
      startedAt: new Date(k.clock.now),
      startedGameDate: "2027-04-08",
    });
    k.clock.now = addGameDays(k.clock.now, 400);
    const { body } = await k.call("GET", "/story");
    expect(body.facts).toMatchObject({ bigPurchases: 1, weddingsAttended: 2, familyVisits: 1 });
    expect((body.facts as { daysInDelhi: number }).daysInDelhi).toBeGreaterThanOrEqual(399);
    expect((body.chapters as unknown[]).length).toBe(12);
    expect(body.current).toMatchObject({ n: 1 });
  });

  it("names the Player's company in a later chapter's words", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(jobs).values({
      playerId: id,
      companyId: "infosus",
      roleId: "sde",
      level: "L1",
      title: "Software Engineer",
      ctc: 600_000,
      workSchedule: companies.find((c) => c.id === "infosus")?.workSchedule as never,
      startedAt: new Date(k.clock.now),
      startedGameDate: "2027-04-08",
    });
    const home = await storyHome(k.db, id);
    expect(home?.companyName).toBe(companies.find((c) => c.id === "infosus")?.name);
  });
});
