import { describe, expect, it } from "vitest";
import {
  ballProgress,
  brokeWindow,
  GULLY_BALLS,
  GULLY_WICKETS,
  type GullyState,
  gullyDone,
  gullyLift,
  gullyOpen,
  gullyScore,
  RUN_UP,
  SWEET_SPOT,
  startGully,
  swingGully,
  tickGully,
} from "./gully";

/** Runs the clock until the current ball is at `p` of its flight. */
function until(s: GullyState, p: number): GullyState {
  const ball = s.balls[s.i];
  if (!ball) return s;
  return tickGully(s, RUN_UP + p * ball.speed - s.t);
}

describe("gully cricket", () => {
  it("bowls the same twelve balls for the same seed", () => {
    expect(startGully("a").balls).toEqual(startGully("a").balls);
    expect(startGully("a").balls).toHaveLength(GULLY_BALLS);
  });

  it("a swing during the run-up does nothing", () => {
    const s = startGully("x");
    expect(swingGully(tickGully(s, 0.2))).toMatchObject({ i: 0, runs: 0 });
  });

  it("a perfectly timed swing is a six or upar gaya, never anything else", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const s = swingGully(until(startGully(seed), SWEET_SPOT));
      const last = s.log[0];
      expect(last).toBeDefined();
      if (last?.kind === "runs") expect(last.runs).toBe(6);
      else expect(last?.how).toBe("upar-gaya");
    }
  });

  it("a slightly early swing is a four", () => {
    const s = swingGully(until(startGully("q"), SWEET_SPOT - 0.08));
    expect(s.log[0]).toMatchObject({ kind: "runs", runs: 4 });
    expect(s.runs).toBe(4);
  });

  it("a ball left alone is bowled if straight, a dot otherwise", () => {
    const s = startGully("leave");
    const ball = s.balls[0];
    const after = tickGully(s, RUN_UP + 2 * (ball?.speed ?? 1));
    expect(after.i).toBe(1);
    expect(after.log[0]?.kind).toBe(ball?.straight ? "out" : "runs");
  });

  it("ends after two wickets or twelve balls", () => {
    let s = startGully("w");
    while (!gullyDone(s)) s = tickGully(s, 5);
    expect(s.wickets === GULLY_WICKETS || s.i === GULLY_BALLS).toBe(true);
    expect(tickGully(s, 1)).toBe(s);
  });

  it("progress counts from the release", () => {
    const s = startGully("p");
    expect(ballProgress(tickGully(s, RUN_UP))).toBeCloseTo(0);
  });

  it("scores runs against a target of 30", () => {
    expect(gullyScore({ runs: 0 })).toBe(0);
    expect(gullyScore({ runs: 15 })).toBe(50);
    expect(gullyScore({ runs: 60 })).toBe(100);
  });

  it("is played on weekday evenings and weekend days", () => {
    expect(gullyOpen({ hour: 17, weekday: 2 })).toBe(true);
    expect(gullyOpen({ hour: 11, weekday: 2 })).toBe(false);
    expect(gullyOpen({ hour: 11, weekday: 0 })).toBe(true);
    expect(gullyOpen({ hour: 20, weekday: 6 })).toBe(false);
  });

  it("lifts the mood more for a good innings", () => {
    expect(gullyLift(80)).toBeGreaterThan(gullyLift(10));
    expect(gullyLift(10)).toBeGreaterThan(0);
  });

  it("breaks a window rarely, the same way for the same day", () => {
    const days = Array.from({ length: 400 }, (_, n) => brokeWindow("p1", `2027-1-${n}`));
    const broke = days.filter(Boolean).length;
    expect(broke).toBeGreaterThan(5);
    expect(broke).toBeLessThan(80);
    expect(brokeWindow("p1", "2027-1-3")).toBe(brokeWindow("p1", "2027-1-3"));
  });
});
