import { describe, expect, it } from "vitest";
import {
  CHAI_SECONDS,
  CHAI_TARGET,
  canExit,
  chaiScore,
  inCutZone,
  isSolvable,
  jamScore,
  KITE_RIVALS,
  kiteDone,
  kiteScore,
  makeJam,
  makeWifi,
  pressLight,
  pullKite,
  rivalX,
  serveChai,
  startChai,
  startKite,
  tickChai,
  tickKite,
  type Vehicle,
  wifiScore,
} from "./index";

describe("traffic jam", () => {
  it("makes solvable jams with something stuck, the same for the same seed", () => {
    for (const seed of ["a", "ito-1", "laxmi-2", "x9", "zz"]) {
      const jam = makeJam(seed);
      expect(jam).toHaveLength(11);
      expect(isSolvable(jam)).toBe(true);
      expect(jam.some((v) => !canExit(jam, v.id))).toBe(true);
      expect(makeJam(seed)).toEqual(jam);
    }
  });

  it("blocks a vehicle behind another and frees it once that one is gone", () => {
    const vs: Vehicle[] = [
      { id: 0, kind: "bike", r: 0, c: 0, len: 1, dir: "right" },
      { id: 1, kind: "auto", r: 0, c: 3, len: 2, dir: "down" },
    ];
    expect(canExit(vs, 0)).toBe(false);
    expect(canExit(vs, 1)).toBe(true);
    expect(
      canExit(
        vs.filter((v) => v.id !== 1),
        0,
      ),
    ).toBe(true);
    expect(isSolvable(vs)).toBe(true);
  });

  it("spots a deadlock", () => {
    const vs: Vehicle[] = [
      { id: 0, kind: "bike", r: 0, c: 0, len: 1, dir: "right" },
      { id: 1, kind: "bike", r: 0, c: 1, len: 1, dir: "left" },
    ];
    expect(isSolvable(vs)).toBe(false);
  });

  it("scores clearing everything fast above clearing part of it", () => {
    expect(jamScore({ total: 10, cleared: 10, blockedTaps: 0, secondsLeft: 30 })).toBe(90);
    expect(jamScore({ total: 10, cleared: 10, blockedTaps: 0, secondsLeft: 0 })).toBe(70);
    expect(jamScore({ total: 10, cleared: 5, blockedTaps: 0, secondsLeft: 0 })).toBe(35);
    expect(jamScore({ total: 10, cleared: 0, blockedTaps: 50, secondsLeft: 0 })).toBe(0);
  });
});

describe("chai rush", () => {
  it("serves a matching cup and wastes a wrong one", () => {
    let s = startChai("t");
    s = tickChai(s, 0.1);
    const first = s.queue[0];
    if (!first) throw new Error("nobody came");
    const wrong = serveChai(s, ["adrak", "elaichi", "adrak"]);
    expect(wrong.wrongServes).toBe(1);
    const right = serveChai(s, [...first.order].reverse());
    expect(right.served).toBe(1);
    expect(right.queue.some((c) => c.id === first.id)).toBe(false);
  });

  it("lets customers walk off when they wait too long", () => {
    let s = startChai("t");
    for (let i = 0; i < 100; i++) s = tickChai(s, 0.5);
    expect(s.walkedOff).toBeGreaterThan(0);
    expect(s.queue.length).toBeLessThanOrEqual(3);
  });

  it("scores", () => {
    expect(chaiScore({ served: CHAI_TARGET, wrongServes: 0 })).toBe(100);
    expect(chaiScore({ served: 0, wrongServes: 4 })).toBe(0);
  });
});

describe("wifi fix", () => {
  it("makes growing sequences and a named cable", () => {
    const p = makeWifi("x");
    expect(p.rounds.map((r) => r.length)).toEqual([3, 4, 5]);
    expect(p.clue.length).toBeGreaterThan(0);
    expect(makeWifi("x")).toEqual(p);
  });

  it("judges presses", () => {
    const seq = ["red", "green"] as const;
    expect(pressLight([...seq], [], "red")).toBe("right");
    expect(pressLight([...seq], ["red"], "green")).toBe("done");
    expect(pressLight([...seq], [], "blue")).toBe("wrong");
  });

  it("scores a clean fix 100 and mistakes cost", () => {
    expect(wifiScore(0, true)).toBe(100);
    expect(wifiScore(2, true)).toBe(60);
    expect(wifiScore(3, false)).toBeLessThan(30);
  });
});

describe("kite patang", () => {
  it("cuts a rival pulled while it crosses the middle, and slackens otherwise", () => {
    let s = startKite("k");
    const rival = s.rivals[0];
    if (!rival) throw new Error("no rival");
    expect(inCutZone(rival, rival.speed / 2)).toBe(true);
    expect(rivalX(rival, 0)).toBeCloseTo(0);
    s = pullKite(s);
    expect(s.slack).toBe(1);
    s = tickKite(s, rival.speed / 2);
    s = pullKite(s);
    expect(s.cut).toBe(1);
    expect(s.current).toBe(1);
  });

  it("lets a rival escape after its passes, and ends after the last", () => {
    let s = startKite("k");
    for (let i = 0; i < KITE_RIVALS; i++) s = tickKite(s, 100);
    expect(kiteDone(s)).toBe(true);
    expect(s.escaped).toBe(KITE_RIVALS);
    expect(kiteScore(s)).toBe(0);
  });

  it("scores", () => {
    expect(kiteScore({ cut: 5, slack: 0 })).toBe(100);
    expect(kiteScore({ cut: 3, slack: 0 })).toBe(60);
  });
});

describe("a run played well reaches its quests' pass marks", () => {
  // The highest pass mark any kite-patang or chai-rush quest asks for (data/quests/*.json).
  const PASS = 60;

  it("kite patang: pulling on each crossing (at 20 frames a second) cuts enough kites", () => {
    for (const seed of ["shahdara-kite-fight-1-0", "sankranti-1-0", "x"]) {
      let s = startKite(seed);
      for (let frame = 0; frame < 10_000 && !kiteDone(s); frame++) {
        s = tickKite(s, 0.05);
        const rival = s.rivals[s.current];
        if (rival && inCutZone(rival, s.t)) s = pullKite(s);
      }
      expect(kiteDone(s)).toBe(true);
      expect(kiteScore(s)).toBeGreaterThanOrEqual(PASS);
    }
  });

  it("chai rush: serving each order a second after it is seen fills enough cups in the time", () => {
    for (const seed of ["noida-18-chai-rush-1-0", "cp-chai-rush-1-0", "y"]) {
      let s = startChai(seed);
      let busy = 0;
      for (let t = 0; t < CHAI_SECONDS; t += 0.1) {
        s = tickChai(s, 0.1);
        busy -= 0.1;
        const next = s.queue[0];
        if (next && busy <= 0) {
          s = serveChai(s, next.order);
          busy = 1;
        }
      }
      expect(chaiScore(s)).toBeGreaterThanOrEqual(PASS);
    }
  });
});
