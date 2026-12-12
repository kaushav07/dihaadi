import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { REAL_DAY_MS } from "../../shared/clock";
import { TUTORIAL_STEPS } from "../../shared/tutorial";
import { playerEconomy } from "../db/schema";
import { socialKit } from "../friends/test-kit";

describe("/api/tutorial", () => {
  it("needs a signed-in Player", async () => {
    expect((await socialKit().call("GET", "/tutorial", undefined, false)).status).toBe(401);
  });

  it("starts for a new Life and carries on after a reload", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("GET", "/tutorial")).body.tutorial).toEqual({ step: 0, done: false, skipped: false });
    expect((await k.call("POST", "/tutorial/step", { step: "welcome" })).body.tutorial).toMatchObject({ step: 1 });
    // A repeat, or a step that is not showing, changes nothing.
    expect((await k.call("POST", "/tutorial/step", { step: "welcome" })).body.tutorial).toMatchObject({ step: 1 });
    expect((await k.call("POST", "/tutorial/step", { step: "eat" })).body.tutorial).toMatchObject({ step: 1 });
    expect((await k.call("GET", "/tutorial")).body.tutorial).toMatchObject({ step: 1, done: false });
  });

  it("ends after the last step", async () => {
    const k = socialKit();
    await k.withLife();
    let last: unknown;
    for (const step of TUTORIAL_STEPS) last = (await k.call("POST", "/tutorial/step", { step })).body.tutorial;
    expect(last).toEqual({ step: TUTORIAL_STEPS.length, done: true, skipped: false });
  });

  it("can be skipped", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("POST", "/tutorial/skip")).body.tutorial).toMatchObject({ done: true, skipped: true });
    expect((await k.call("GET", "/tutorial")).body.tutorial).toMatchObject({ done: true });
  });

  it("is done for a Life whose document is from before the tutorial", async () => {
    const k = socialKit();
    await k.withLife();
    await k.call("GET", "/tutorial"); // makes the document
    const playerId = await k.playerId();
    const row = await k.db.select().from(playerEconomy).where(eq(playerEconomy.playerId, playerId)).get();
    const { tutorial: _, ...old } = row?.state ?? ({} as Record<string, unknown>);
    await k.db
      .update(playerEconomy)
      .set({ state: old as never })
      .where(eq(playerEconomy.playerId, playerId));
    expect((await k.call("GET", "/tutorial")).body.tutorial).toMatchObject({ done: true, skipped: false });
  });

  it("does not start on an experienced Player whose document is made late", async () => {
    const k = socialKit();
    await k.withLife();
    k.clock.now += 3 * REAL_DAY_MS;
    expect((await k.call("GET", "/tutorial")).body.tutorial).toMatchObject({ done: true, skipped: false });
  });

  it("keeps going for a new Player who started it, even days later", async () => {
    const k = socialKit();
    await k.withLife();
    await k.call("POST", "/tutorial/step", { step: "welcome" });
    k.clock.now += 3 * REAL_DAY_MS;
    expect((await k.call("GET", "/tutorial")).body.tutorial).toMatchObject({ step: 1, done: false });
  });

  it("rejects unknown steps", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("POST", "/tutorial/step", { step: "fly" })).status).toBe(404);
    expect((await k.call("POST", "/tutorial/step", {})).status).toBe(400);
  });
});
