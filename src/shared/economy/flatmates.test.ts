import { describe, expect, it } from "vitest";
import {
  answerConflict,
  BOND_MIN,
  bondLabel,
  CHORES,
  conflictOn,
  doChore,
  type FlatState,
  flatFor,
  gameWeek,
  myChores,
  newFlat,
  rota,
  settleWeeks,
  waterRunMoves,
} from "./flatmates";

const two = { optionId: "2bhk-noida-62", startMonth: "2027-02", kind: "2bhk-share" as const };
const three = { optionId: "3bhk-noida-50", startMonth: "2027-02", kind: "3bhk-share" as const };

/** A day with a moment in the flat, and one without. */
function dayWith(flat: FlatState, has: boolean): string {
  for (let d = 1; d < 200; d++) {
    const key = `2027-2-${d}`;
    if ((conflictOn(flat, "p1", key) !== null) === has) return key;
  }
  throw new Error("no such day");
}

describe("flatmates", () => {
  it("one flatmate in a 2BHK, two in a 3BHK, each with their own personality", () => {
    expect(newFlat(two, "p1", 100).mates).toHaveLength(1);
    const mates = newFlat(three, "p1", 100).mates;
    expect(mates).toHaveLength(2);
    expect(new Set(mates.map((m) => m.trait)).size).toBe(2);
    expect(new Set(mates.map((m) => m.name)).size).toBe(2);
    expect(newFlat(three, "p1", 100)).toEqual(newFlat(three, "p1", 100));
  });

  it("keeps the household for the same lease and starts fresh for a new one", () => {
    const flat = { ...newFlat(three, "p1", 100), answered: "x" };
    expect(flatFor(flat, three, "p1", 120)).toBe(flat);
    expect(flatFor(flat, { ...three, startMonth: "2027-05" }, "p1", 120)?.answered).toBeNull();
    expect(flatFor(flat, { ...three, kind: "1rk" }, "p1", 120)).toBeNull();
    expect(flatFor(null, null, "p1", 120)).toBeNull();
  });

  it("turns the rota every week, every chore someone's", () => {
    const flat = newFlat(three, "p1", 0);
    for (let w = 0; w < 3; w++) {
      const r = rota(flat, w);
      expect(Object.keys(r).sort()).toEqual([...CHORES].sort());
      expect(myChores(flat, w)).toHaveLength(1);
    }
    expect(myChores(flat, 0)).not.toEqual(myChores(flat, 1));
  });

  it("doing your chore lifts the mood and the bond, once", () => {
    const flat = newFlat(three, "p1", 10);
    const mine = myChores(flat, 10)[0];
    if (!mine) throw new Error("no chore");
    const done = doChore(flat, mine, 10);
    expect(done?.mood).toBeGreaterThan(0);
    expect(done?.flat.mates.every((m) => m.bond >= 1)).toBe(true);
    expect(done && doChore(done.flat, mine, 10)).toBeNull();
    const notMine = CHORES.find((c) => c !== mine) ?? "trash";
    expect(doChore(flat, notMine, 10)).toBeNull();
  });

  it("splits the water run UPI-style: the flatmates pay back their share", () => {
    const moves = waterRunMoves(newFlat(three, "p1", 0));
    expect(moves[0]?.amount).toBe(-80);
    expect(moves.slice(1).map((m) => m.amount)).toEqual([27, 27]);
    expect(moves[1]?.note).toMatch(/^UPI from /);
  });

  it("a skipped chore costs mood and goodwill when the week ends", () => {
    const flat = newFlat(two, "p1", 10);
    const r = settleWeeks(flat, 11, "p1");
    expect(r.flat.week).toBe(11);
    expect(r.flat.done).toEqual([]);
    expect(r.mood).toBeLessThan(0);
    expect(r.flat.mates[0]?.bond).toBeLessThan(0);
    expect(r.notes.join(" ")).toContain("Rota pe tumhara naam tha");
  });

  it("does not punish a week whose chores were done, and nothing before the week ends", () => {
    let flat = newFlat(three, "p1", 10);
    for (const c of myChores(flat, 10)) flat = doChore(flat, c, 10)?.flat ?? flat;
    expect(settleWeeks(flat, 10, "p1").mood).toBe(0);
    const r = settleWeeks(flat, 11, "p1");
    expect(r.notes.join(" ")).not.toContain("Rota pe tumhara naam tha");
  });

  it("settles at most eight weeks after a long break, and the bond stays in range", () => {
    const r = settleWeeks(newFlat(two, "p1", 0), 100, "p1");
    expect(r.flat.week).toBe(100);
    expect(r.flat.mates[0]?.bond).toBeGreaterThanOrEqual(BOND_MIN);
  });

  it("has a moment some days, the same for the same day, answered once", () => {
    const flat = newFlat(three, "p1", 0);
    const day = dayWith(flat, true);
    const today = conflictOn(flat, "p1", day);
    expect(today?.text).toContain(today?.mate.name ?? "?");
    const choice = today?.choices[0];
    if (!today || !choice) throw new Error("no moment");
    const r = answerConflict(flat, "p1", day, choice.id);
    expect(r?.mood).toBe(choice.mood);
    expect(r?.flat.mates.find((m) => m.id === today.mate.id)?.bond).toBe(choice.bond);
    expect(r && answerConflict(r.flat, "p1", day, choice.id)).toBeNull();
    expect(answerConflict(flat, "p1", dayWith(flat, false), "buy")).toBeNull();
    expect(answerConflict(flat, "p1", day, "nope")).toBeNull();
  });

  it("labels the bond in words, and counts weeks from Monday", () => {
    expect(bondLabel(8)).toBe("Best buddies");
    expect(bondLabel(-8)).toBe("Cold war");
    // 1 Feb 2027 is a Monday, 31 Jan a Sunday.
    expect(gameWeek({ year: 2027, month: 2, day: 1 })).toBe(gameWeek({ year: 2027, month: 2, day: 7 }));
    expect(gameWeek({ year: 2027, month: 1, day: 31 })).toBe(gameWeek({ year: 2027, month: 2, day: 1 }) - 1);
  });
});
