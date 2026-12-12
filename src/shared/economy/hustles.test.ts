import { describe, expect, it } from "vitest";
import { festivalCalendar } from "../seasons/festivals";
import {
  BRAND_DEALS,
  demandFactor,
  MARKETS,
  NEW_REELS,
  NEW_STALL,
  NEW_TUITION,
  nextStudent,
  type Reels,
  runStall,
  SPOTS,
  settleTuition,
  shootReel,
  spotAt,
  stallHour,
  stallItem,
  TUITION,
  tuitionHour,
} from "./hustles";

describe("tuition", () => {
  it("offers neighbours' kids at ₹3,000 to ₹6,000 a month, the same each time", () => {
    for (let i = 0; i < 40; i++) {
      const kid = nextStudent("p1", i);
      expect(kid.fee).toBeGreaterThanOrEqual(3_000);
      expect(kid.fee).toBeLessThanOrEqual(6_000);
      expect(kid.fee % 500).toBe(0);
    }
    expect(nextStudent("p1", 3)).toEqual(nextStudent("p1", 3));
  });

  it("runs on weekday evenings only", () => {
    expect(tuitionHour(2, 18)).toBe(true);
    expect(tuitionHour(2, 10)).toBe(false);
    expect(tuitionHour(0, 18)).toBe(false);
    expect(tuitionHour(6, 18)).toBe(false);
  });

  it("pays the full fee for the classes the parents expect, and keeps them happy", () => {
    const kid = nextStudent("p1", 0);
    const r = settleTuition({ ...NEW_TUITION, students: [kid], sessions: TUITION.expected, taken: 1 }, "p1");
    expect(r.fees).toEqual([{ amount: kid.fee, note: expect.stringContaining("Tuition fee") }]);
    expect(r.tuition.students[0]?.satisfaction).toBe(kid.satisfaction + 1);
    expect(r.tuition.sessions).toBe(0);
  });

  it("pays part of the fee for fewer classes, and a neglected kid leaves", () => {
    let t = { ...NEW_TUITION, students: [nextStudent("p1", 0)], sessions: 1, taken: 1 };
    let r = settleTuition(t, "p1");
    expect(r.fees[0]?.amount).toBe(Math.round((t.students[0]?.fee ?? 0) / TUITION.expected));
    t = r.tuition;
    r = settleTuition(t, "p1");
    expect(r.fees).toEqual([]);
    expect(r.tuition.students).toEqual([]);
    expect(r.notes[0]).toContain("won't come");
  });

  it("brings a new kid by word of mouth when the parents are delighted", () => {
    const kid = { ...nextStudent("p1", 0), satisfaction: 4 };
    const r = settleTuition({ ...NEW_TUITION, students: [kid], sessions: 6, taken: 1 }, "p1");
    expect(r.tuition.students).toHaveLength(2);
    expect(r.tuition.taken).toBe(2);
    expect(r.notes[0]).toContain("Word got around");
  });
});

describe("Instaglam reels", () => {
  it("finds the spot from where the Player stands", () => {
    expect(spotAt("station:khan-market")?.id).toBe("india-gate");
    expect(spotAt("area:hauz-khas")?.id).toBe("hauz-khas");
    expect(spotAt("hub:connaught-place")?.id).toBe("cp");
    expect(spotAt("home")).toBeNull();
  });

  it("grows followers on a seeded curve and pays brand deals at milestones once", () => {
    let reels: Reels = NEW_REELS;
    let paid = 0;
    const deals: number[] = [];
    for (let i = 0; i < 80; i++) {
      const spot = SPOTS[i % SPOTS.length];
      if (!spot) throw new Error("spot");
      const shot = shootReel(reels, spot, "p1", `2027-3-${i}`);
      expect(shot.gained).toBeGreaterThan(0);
      reels = shot.reels;
      for (const d of shot.deals) {
        paid += d.pay;
        deals.push(d.followers);
      }
    }
    expect(reels.followers).toBeGreaterThan(10_000);
    expect(new Set(deals).size).toBe(deals.length);
    expect(deals[0]).toBe(1_000);
    expect(paid).toBe(BRAND_DEALS.filter((d) => reels.followers >= d.followers).reduce((n, d) => n + d.pay, 0));
    const again = shootReel(NEW_REELS, SPOTS[0] as never, "p1", "x");
    expect(again).toEqual(shootReel(NEW_REELS, SPOTS[0] as never, "p1", "x"));
  });

  it("gains less from the same spot twice running", () => {
    const spot = SPOTS[2] as never;
    const fresh = shootReel({ ...NEW_REELS, followers: 5_000, lastSpot: "india-gate" }, spot, "p9", "d");
    const stale = shootReel({ ...NEW_REELS, followers: 5_000, lastSpot: "cp" }, spot, "p9", "d");
    expect(stale.gained).toBeLessThan(fresh.gained);
  });
});

describe("weekend stall", () => {
  const haat = MARKETS[0];
  if (!haat) throw new Error("market");

  it("opens on weekends only", () => {
    expect(stallHour(6, 12)).toBe(true);
    expect(stallHour(0, 19)).toBe(true);
    expect(stallHour(3, 12)).toBe(false);
    expect(stallHour(6, 21)).toBe(false);
  });

  it("sells for a profit, never more than the stock", () => {
    const stall = { ...NEW_STALL, stock: { diyas: 10, dupattas: 50, jhumkas: 50 } };
    const r = runStall(stall, haat, { year: 2027, month: 3, day: 13 }, "p1");
    for (const s of r.sold) {
      const item = stallItem(s.id);
      expect(s.qty).toBeLessThanOrEqual(stall.stock[s.id as keyof typeof stall.stock]);
      expect(s.revenue).toBe(s.qty * (item?.price ?? 0));
      expect(item?.price ?? 0).toBeGreaterThan(item?.cost ?? 0);
    }
    expect(r.revenue).toBeGreaterThan(haat.fee);
    expect(r.stall.earned).toBe(r.revenue);
    expect(r.stall.lastDay).toBe("2027-3-13");
  });

  it("sells diyas before Diwali and woollens in winter", () => {
    const diwali = festivalCalendar(2027).find((s) => s.id === "diwali")?.start;
    if (!diwali) throw new Error("diwali");
    const diyas = stallItem("diyas");
    const stoles = stallItem("stoles");
    if (!diyas || !stoles) throw new Error("items");
    expect(demandFactor(diyas, { year: 2027, month: diwali.month, day: diwali.day - 5 })).toBeGreaterThan(3);
    expect(demandFactor(diyas, { year: 2027, month: 6, day: 5 })).toBe(1);
    expect(demandFactor(stoles, { year: 2027, month: 1, day: 10 })).toBeGreaterThan(
      demandFactor(stoles, { year: 2027, month: 6, day: 10 }),
    );
  });
});
