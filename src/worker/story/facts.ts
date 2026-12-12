import { and, count, eq, gt, sum } from "drizzle-orm";
import { companies } from "../../shared/companies";
import { milestonesOf, normalizeEconomy } from "../../shared/economy/state";
import { gameDaysBetween } from "../../shared/jobs/game-time";
import { levelOf } from "../../shared/social/friends";
import { homeOf, type StoryFacts, type StoryHome } from "../../shared/social/story";
import type { Db } from "../db";
import {
  attendanceMonths,
  collectionStamps,
  friendships,
  jobHistory,
  jobs,
  lives,
  payslips,
  playerEconomy,
  vehicles,
} from "../db/schema";

/**
 * Where each story fact comes from. A provider reads one thing about the Life and returns the
 * facts it knows; a fact nobody provides reads as 0. When a new system lands, add a provider here
 * and the chapters gated on it open by themselves.
 */
export type FactProvider = (db: Db, playerId: string, now: number) => Promise<Partial<StoryFacts>>;

const life: FactProvider = async (db, playerId, now) => {
  const row = await db
    .select({ bank: lives.bankBalance, createdAt: lives.createdAt })
    .from(lives)
    .where(eq(lives.playerId, playerId))
    .get();
  return {
    bankBalance: row?.bank ?? 0,
    daysInDelhi: row ? gameDaysBetween(row.createdAt.getTime(), now) : 0,
  };
};

const job: FactProvider = async (db, playerId) => {
  const [current, left] = await Promise.all([
    db.select({ n: count() }).from(jobs).where(eq(jobs.playerId, playerId)).get(),
    db.select({ n: count() }).from(jobHistory).where(eq(jobHistory.playerId, playerId)).get(),
  ]);
  return { hasJob: Math.min(1, current?.n ?? 0), jobSwitches: left?.n ?? 0 };
};

const work: FactProvider = async (db, playerId) => {
  const [days, paid] = await Promise.all([
    db
      .select({ n: sum(attendanceMonths.present) })
      .from(attendanceMonths)
      .where(eq(attendanceMonths.playerId, playerId))
      .get(),
    db
      .select({ n: count() })
      .from(payslips)
      .where(and(eq(payslips.playerId, playerId), gt(payslips.inHand, 0)))
      .get(),
  ]);
  return { daysWorked: Number(days?.n ?? 0), salaries: paid?.n ?? 0 };
};

const collected: FactProvider = async (db, playerId) => {
  const rows = await db
    .select({ kind: collectionStamps.kind, id: collectionStamps.itemId })
    .from(collectionStamps)
    .where(eq(collectionStamps.playerId, playerId))
    .all();
  return {
    placesVisited: rows.filter((r) => r.kind === "place").length,
    dishesEaten: rows.filter((r) => r.kind === "dish").length,
    cyberCityVisits: rows.some((r) => r.kind === "place" && r.id === "hub:cyber-city") ? 1 : 0,
  };
};

const friends: FactProvider = async (db, playerId) => {
  const rows = await db
    .select({ points: friendships.points })
    .from(friendships)
    .where(eq(friendships.playerId, playerId))
    .all();
  return { bestFriendLevel: Math.max(0, ...rows.map((r) => levelOf(r.points))) };
};

/**
 * Appraisals had, promotions won, homes moved into, weddings attended, family visits and big buys
 * (EMI buys from the economy document, plus every vehicle owned) from the economy document.
 */
const economy: FactProvider = async (db, playerId) => {
  const [row, owned] = await Promise.all([
    db.select({ state: playerEconomy.state }).from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get(),
    db.select({ n: count() }).from(vehicles).where(eq(vehicles.playerId, playerId)).get(),
  ]);
  const m = milestonesOf(normalizeEconomy(row?.state));
  return {
    appraisals: m.appraisals,
    promotions: m.promotions,
    houseMoves: m.moves,
    bigPurchases: m.bigBuys + (owned?.n ?? 0),
    weddingsAttended: m.weddings,
    familyVisits: m.visits,
  };
};

export const FACT_PROVIDERS: readonly FactProvider[] = [life, job, work, collected, friends, economy];

/** Every fact about the Life the story gates on. */
export async function storyFacts(db: Db, playerId: string, now: number): Promise<Partial<StoryFacts>> {
  const parts = await Promise.all(FACT_PROVIDERS.map((p) => p(db, playerId, now)));
  return Object.assign({}, ...parts);
}

/**
 * The Player's real home for the story's words: the lease from the Ghar app if they moved, or
 * the single room in the Area they chose, at that city's room rent, and the company they work at.
 * Null without a Life.
 */
export async function storyHome(db: Db, playerId: string): Promise<StoryHome | null> {
  const [life, economy, job] = await Promise.all([
    db.select({ areaId: lives.areaId, cityId: lives.cityId }).from(lives).where(eq(lives.playerId, playerId)).get(),
    db.select({ state: playerEconomy.state }).from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get(),
    db.select({ companyId: jobs.companyId }).from(jobs).where(eq(jobs.playerId, playerId)).get(),
  ]);
  if (!life) return null;
  const home = homeOf(life, normalizeEconomy(economy?.state ?? null).lease);
  const company = job ? companies.find((c) => c.id === job.companyId) : undefined;
  return company ? { ...home, companyName: company.name } : home;
}
