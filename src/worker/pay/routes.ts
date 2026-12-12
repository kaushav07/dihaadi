import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { companies } from "../../shared/companies";
import { normalizeEconomy } from "../../shared/economy/state";
import { roomRent } from "../../shared/payroll";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { attendance, jobs, lives, payslips, playerEconomy } from "../db/schema";

/** Payslips the laptop shows, newest first. */
export const PAYSLIPS_LIMIT = 12;

/**
 * `GET /api/pay`: recent payslips, the Leave Balance and the rent. Read-only: pay day itself is
 * settled by `POST /api/check-in`, so the client checks in before opening this.
 */
export function payRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const [life, job, state, slips, economy] = await Promise.all([
      db
        .select({ bankBalance: lives.bankBalance, cityId: lives.cityId })
        .from(lives)
        .where(eq(lives.playerId, playerId))
        .get(),
      db
        .select({ companyId: jobs.companyId, startedAt: jobs.startedAt })
        .from(jobs)
        .where(eq(jobs.playerId, playerId))
        .get(),
      db.select().from(attendance).where(eq(attendance.playerId, playerId)).get(),
      db
        .select()
        .from(payslips)
        .where(eq(payslips.playerId, playerId))
        .orderBy(desc(payslips.month))
        .limit(PAYSLIPS_LIMIT),
      db.select({ state: playerEconomy.state }).from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get(),
    ]);
    if (!life) return c.json({ error: "no_life" }, 404);

    const lease = economy ? normalizeEconomy(economy.state).lease : null;
    const company = job ? companies.find((co) => co.id === job.companyId) : undefined;
    const current = state && job && state.jobStartedAt.getTime() === job.startedAt.getTime();
    return c.json({
      bankBalance: life.bankBalance,
      // The leased home's rent once there is one; the single room's until then.
      rent: lease ? lease.rent : roomRent(life.cityId),
      leased: lease !== null,
      leave: company
        ? {
            yearly: company.leaveBalance,
            // Before the first catch-up the whole yearly allowance is still there.
            left: current
              ? { casual: state.casualLeft, sick: state.sickLeft, earned: state.earnedLeft }
              : company.leaveBalance,
          }
        : null,
      payslips: slips.map(({ playerId: _, ...s }) => ({
        ...s,
        companyName: s.companyId ? (companies.find((co) => co.id === s.companyId)?.name ?? s.companyId) : null,
      })),
    });
  });

  return app;
}
