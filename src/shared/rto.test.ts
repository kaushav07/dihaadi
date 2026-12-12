import { describe, expect, it } from "vitest";
import {
  course,
  DRIVING_FEE,
  LEARNER_FEE,
  LL_VALID_DAYS,
  LL_WAIT_DAYS,
  learnerStatus,
  RTOS,
  type Slot,
  slotOpen,
  startTrack,
  steer,
  TRACK_PASS,
  type TrackState,
  tickTrack,
  trackDone,
  trackScore,
  wanted,
} from "./rto";

/** Drives the whole course perfectly. */
function drivePerfectly(s: TrackState): TrackState {
  let t = s;
  while (!trackDone(t)) {
    while (t.lane < wanted(t)) t = steer(t, 1);
    while (t.lane > wanted(t)) t = steer(t, -1);
    t = tickTrack(t, t.course.beat);
  }
  return t;
}

describe("the RTO", () => {
  it("charges real fees: ₹200 for the LL, about ₹1,000 for the DL", () => {
    expect(LEARNER_FEE).toBe(200);
    expect(DRIVING_FEE).toBe(1_000);
    expect(RTOS.map((r) => r.id)).toEqual(["sarai-kale-khan", "janakpuri", "noida-33"]);
  });

  it("makes a learner wait 30 game days, then lets them test until it lapses", () => {
    const ll = { kind: "car" as const, issuedAt: 0 };
    expect(learnerStatus(undefined, 0)).toBe("none");
    expect(learnerStatus(ll, LL_WAIT_DAYS - 1)).toBe("waiting");
    expect(learnerStatus(ll, LL_WAIT_DAYS)).toBe("ready");
    expect(learnerStatus(ll, LL_VALID_DAYS)).toBe("expired");
  });

  it("opens a slot for two game hours from its start", () => {
    const slot: Slot = { kind: "car", rtoId: "janakpuri", at: 1000 };
    expect(slotOpen(slot, 999, 100)).toBe(false);
    expect(slotOpen(slot, 1000, 100)).toBe(true);
    expect(slotOpen(slot, 1199, 100)).toBe(true);
    expect(slotOpen(slot, 1200, 100)).toBe(false);
  });

  it("an 8 for two-wheelers, parking for cars", () => {
    expect(course("two-wheeler").title).toContain("8");
    expect(course("car").title).toContain("parking");
  });

  it("passes a clean drive", () => {
    const end = drivePerfectly(startTrack("two-wheeler", "s1"));
    expect(end.faults).toBe(0);
    expect(trackScore(end)).toBe(100);
  });

  it("fails a drive that never steers, past the faults allowed", () => {
    let s = startTrack("two-wheeler", "s2");
    while (!trackDone(s)) s = tickTrack(s, s.course.beat);
    expect(s.faults).toBeGreaterThan(s.course.maxFaults);
    expect(trackScore(s)).toBeLessThan(TRACK_PASS);
  });

  it("steers within the lane and wobbles the same for the same seed", () => {
    let s = startTrack("car", "x");
    s = steer(steer(steer(s, 1), 1), 1);
    expect(s.lane).toBe(1);
    expect(startTrack("car", "x").wobble).toEqual(startTrack("car", "x").wobble);
  });
});
