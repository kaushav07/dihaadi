import { describe, expect, it } from "vitest";
import {
  canRegister,
  INSTITUTES,
  LIBRARY,
  luck,
  mbaTier,
  NEW_EXAMS,
  percentileOf,
  STUDY,
  settleExam,
  studied,
  type TrackState,
} from "./exams";

const upsc = (prep: number, stage: "registered" | "prelims" | "mains" = "registered"): TrackState => ({
  ...NEW_EXAMS.upsc,
  prep,
  attempt: { year: 2027, stage },
});

/** Runs a whole UPSC year for a Player: prelims, mains, interview. */
function upscYear(playerId: string, prep: number) {
  let t = upsc(prep);
  for (const month of ["2027-05", "2027-09", "2027-12"]) {
    const r = settleExam("upsc", t, playerId, month);
    t = r.track;
    if (r.result) return r.result;
  }
  return null;
}

describe("coaching and study", () => {
  it("prices coaching like the real lanes: ₹1–1.5 lakh for UPSC, less for CAT", () => {
    for (const i of INSTITUTES.filter((i) => i.track === "upsc")) {
      expect(i.fee).toBeGreaterThanOrEqual(1_00_000);
      expect(i.fee).toBeLessThanOrEqual(1_50_000);
    }
    expect(LIBRARY.monthly).toBeGreaterThanOrEqual(2_000);
    expect(LIBRARY.monthly).toBeLessThanOrEqual(3_000);
  });

  it("raises prep with each sitting, more in class, thinning towards 100", () => {
    expect(studied(0, STUDY.class.gain)).toBeGreaterThan(studied(0, STUDY.home.gain));
    expect(studied(90, 6) - 90).toBeLessThan(studied(10, 6) - 10);
    let p = 0;
    for (let i = 0; i < 500; i++) p = studied(p, STUDY.class.gain);
    expect(p).toBeLessThanOrEqual(100);
    expect(p).toBeGreaterThan(95);
  });
});

describe("the exam calendar", () => {
  it("takes UPSC forms January to April and CAT forms July to September", () => {
    expect(canRegister("upsc", "2027-02")).toBe(true);
    expect(canRegister("upsc", "2027-06")).toBe(false);
    expect(canRegister("cat", "2027-08")).toBe(true);
    expect(canRegister("cat", "2027-11")).toBe(false);
  });

  it("does nothing in a month with no exam", () => {
    const t = upsc(50);
    expect(settleExam("upsc", t, "p1", "2027-03")).toEqual({ track: t, result: null, text: null });
    expect(settleExam("upsc", NEW_EXAMS.upsc, "p1", "2027-05").result).toBeNull();
  });

  it("is seeded: the same Player and year always get the same luck", () => {
    expect(luck("p1", "upsc", 2027, "prelims")).toBe(luck("p1", "upsc", 2027, "prelims"));
    expect(Math.abs(luck("p1", "upsc", 2027, "prelims"))).toBeLessThanOrEqual(25);
  });
});

describe("UPSC", () => {
  it("moves through prelims and mains, then the final list", () => {
    let t = upsc(100);
    const pre = settleExam("upsc", t, "p1", "2027-05");
    expect(pre.text).toContain("prelims");
    t = pre.track;
    if (t.attempt?.stage === "prelims") {
      const mains = settleExam("upsc", t, "p1", "2027-09");
      expect(mains.text).toContain("mains");
    }
  });

  it("is rare but possible: a few toppers in a hundred with serious prep, nearly none without", () => {
    const clears = (prep: number) =>
      Array.from({ length: 400 }, (_, i) => upscYear(`player-${i}`, prep)).filter((r) => r?.cleared).length;
    const casual = clears(55);
    const serious = clears(92);
    expect(casual).toBeLessThanOrEqual(2);
    expect(serious).toBeGreaterThan(20);
    expect(serious).toBeLessThan(300);
  });

  it("gives a rank and a service on selection, and hope on a miss", () => {
    const results = Array.from({ length: 200 }, (_, i) => upscYear(`q${i}`, 95));
    const win = results.find((r) => r?.cleared);
    expect(win?.rank).toBeGreaterThan(0);
    expect(win?.text).toMatch(/IAS|IPS|IFS|IRS/);
    const miss = results.find((r) => r && !r.cleared);
    expect(miss?.text).toMatch(/Prep stays|Toppers rarely|seekho/);
  });

  it("counts the attempt and keeps the prep after a miss", () => {
    const r = settleExam("upsc", upsc(10), "p1", "2027-05");
    expect(r.track.attempt).toBeNull();
    expect(r.track.attempts).toBe(1);
    expect(r.track.prep).toBe(10);
  });
});

describe("CAT", () => {
  it("maps prep to a percentile, capped below 100", () => {
    expect(percentileOf(60)).toBe(50);
    expect(percentileOf(100)).toBeGreaterThan(98);
    expect(percentileOf(200)).toBe(99.98);
    expect(percentileOf(95)).toBeGreaterThan(percentileOf(80));
  });

  it("says the exam is done in November and gives the percentile in December", () => {
    const t: TrackState = { ...NEW_EXAMS.cat, prep: 90, attempt: { year: 2027, stage: "registered" } };
    expect(settleExam("cat", t, "p1", "2027-11").text).toContain("Results in December");
    const r = settleExam("cat", t, "p1", "2027-12");
    expect(r.result?.percentile).toBeGreaterThan(0);
    expect(r.track.best).toBe(r.result?.percentile);
    expect(r.track.attempt).toBeNull();
  });

  it("opens MBA-track openings from the 85th percentile, the best from the 97th", () => {
    expect(mbaTier(null)).toBeNull();
    expect(mbaTier(80)).toBeNull();
    expect(mbaTier(88)).toBe("mba");
    expect(mbaTier(98.5)).toBe("top");
  });
});
