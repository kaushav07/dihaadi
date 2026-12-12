import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { EXAM_FEES, instituteById, LIBRARY, STUDY, studied } from "../../shared/economy/exams";
import { normalizeEconomy } from "../../shared/economy/state";
import { lives, playerEconomy, studySessions } from "../db/schema";
import { economyHarness } from "./harness.test-util";

type Studied = { track: string; mode: string; prep: number; gained: number; mock: number | null };

describe("/api/economy exams", () => {
  it("enrols at Old Rajinder Nagar only when there, and studies in class for prep", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(2_00_000);
    const lakshya = instituteById("lakshya-ias");
    expect((await h.post(cookie, "/exams/enrol", { instituteId: "lakshya-ias" })).body.error).toBe("not_at_institute");
    await h.standAt("station:rajendra-place");
    const r = await h.post(cookie, "/exams/enrol", { instituteId: "lakshya-ias" });
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(2_00_000 - (lakshya?.fee ?? 0));
    expect(r.body.exams.upsc.institute).toBe("lakshya-ias");
    expect((await h.post(cookie, "/exams/enrol", { instituteId: "lakshya-ias" })).body.error).toBe("already_enrolled");

    await h.rest();
    const s = await h.post(cookie, "/exams/study", { track: "upsc", mode: "class" });
    expect(s.status).toBe(201);
    expect((s.body.studied as Studied).prep).toBe(studied(0, STUDY.class.gain));
    // The class holds the Player: one sitting at a time.
    expect((await h.post(cookie, "/exams/study", { track: "upsc", mode: "class" })).body.error).toBe("busy");
    const row = await h.db.select().from(studySessions).where(eq(studySessions.playerId, "p1")).get();
    expect(row).toMatchObject({ kind: "exam", courseId: "upsc:class" });
  });

  it("closes a finished sitting without touching the Skills, and caps sittings a day", async () => {
    const h = economyHarness();
    const cookie = await h.withLife();
    const skills = (await h.db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.skills;
    for (let i = 0; i < 2; i++) {
      h.at(2027, 2, 10, 9 + i * 3);
      await h.rest();
      expect((await h.post(cookie, "/exams/study", { track: "cat", mode: "home" })).status).toBe(201);
    }
    h.at(2027, 2, 10, 16);
    await h.rest();
    expect((await h.post(cookie, "/exams/study", { track: "cat", mode: "home" })).body.error).toBe("studied_enough");
    expect((await h.db.select().from(lives).where(eq(lives.playerId, "p1")).get())?.skills).toEqual(skills);
    // The learning app sees no open sitting once its time is up.
    const learning = (await (await h.call(cookie, "GET", "/learning")).json()) as { session: unknown };
    expect(learning.session).toBeNull();
  });

  it("charges the library seat monthly and studies there", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(10_000);
    const r = await h.post(cookie, "/exams/library");
    expect(r.body.balance).toBe(10_000 - LIBRARY.monthly);
    expect(r.body.exams.library.active).toBe(true);
    await h.standAt("area:mukherjee-nagar");
    await h.rest();
    expect((await h.post(cookie, "/exams/study", { track: "upsc", mode: "library" })).status).toBe(201);
    h.months(1);
    const v = await h.view(cookie);
    expect(v.balance).toBe(10_000 - 2 * LIBRARY.monthly);
    expect(v.exams.library.active).toBe(true);
  });

  it("takes the UPSC form in spring and sits prelims at the end of May", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(10_000);
    const r = await h.post(cookie, "/exams/register", { track: "upsc" });
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(10_000 - EXAM_FEES.upsc);
    expect((await h.post(cookie, "/exams/register", { track: "upsc" })).body.error).toBe("already_registered");
    expect((await h.post(cookie, "/exams/register", { track: "cat" })).body.error).toBe("forms_closed");
    h.at(2027, 6, 2, 10);
    const v = await h.view(cookie);
    expect(v.inbox.some((n) => n.kind === "exam" && n.text.includes("UPSC 2027"))).toBe(true);
  });

  it("gives a CAT percentile in December, and a good one opens an MBA-track opening", async () => {
    const h = economyHarness();
    h.at(2027, 8, 5, 10);
    const cookie = await h.withLife(10_000);
    expect((await h.post(cookie, "/exams/register", { track: "cat" })).status).toBe(201);
    // Years of prep, written straight into the document.
    const row = await h.db.select().from(playerEconomy).where(eq(playerEconomy.playerId, "p1")).get();
    const state = normalizeEconomy(row?.state);
    state.exams.cat = { ...state.exams.cat, prep: 100 };
    await h.db.update(playerEconomy).set({ state }).where(eq(playerEconomy.playerId, "p1"));
    h.at(2028, 1, 3, 10);
    const v = await h.view(cookie);
    expect(v.exams.cat.best).toBeGreaterThan(85);
    expect(v.exams.cat.tier).not.toBeNull();
    const res = await h.call(cookie, "GET", "/economy/career/openings");
    const { openings } = (await res.json()) as { openings: { title: string }[] };
    expect(openings.some((o) => o.title.includes("MBA track"))).toBe(true);
  });

  it("runs a CAT mock at home for a fee and an estimated percentile", async () => {
    const h = economyHarness();
    const cookie = await h.withLife(5_000);
    await h.rest();
    const r = await h.post(cookie, "/exams/study", { track: "cat", mode: "mock" });
    expect(r.status).toBe(201);
    expect(r.body.balance).toBe(5_000 - STUDY.mock.fee);
    expect((r.body.studied as Studied).mock).toBeGreaterThan(0);
    expect((await h.post(cookie, "/exams/study", { track: "upsc", mode: "mock" })).status).toBe(409);
  });
});
