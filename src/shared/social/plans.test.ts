import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { EMBLEM_ORDER } from "../world/emblems";
import { onOutingHere } from "./plan-data";
import {
  BAIL_POINTS,
  billTotal,
  checkPlanAttendance,
  outingNow,
  outingShare,
  PLAN_TEMPLATES,
  planById,
  planOpen,
  plansFor,
  planWhen,
  SKIP_POINTS,
  skipPenalty,
  splitBill,
  weekendOf,
} from "./plans";

/** Station and hub keys are where a Player can be; `area:<id>` is Home when they live there. */
const known = (key: string) => {
  const [kind, id] = key.split(":");
  const list =
    kind === "station" ? ncrMap.stations : kind === "hub" ? ncrMap.hubs : kind === "area" ? ncrMap.areas : [];
  return list.some((x) => x.id === id);
};

describe("weekend plans", () => {
  it("only meets at places on the map", () => {
    for (const p of PLAN_TEMPLATES) for (const key of p.places) expect(known(key), `${p.id} ${key}`).toBe(true);
  });

  it("finds the weekend ahead", () => {
    // Thu 8 April 2027 -> Sat 10; Sun 11 -> Sat 10; Sat 10 -> itself.
    expect(weekendOf({ year: 2027, month: 4, day: 8 })).toEqual({ year: 2027, month: 4, day: 10 });
    expect(weekendOf({ year: 2027, month: 4, day: 11 })).toEqual({ year: 2027, month: 4, day: 10 });
    expect(weekendOf({ year: 2027, month: 4, day: 10 })).toEqual({ year: 2027, month: 4, day: 10 });
  });

  it("offers two plans from two different friends the Player knows", () => {
    const t = { year: 2027, month: 4, day: 8 };
    expect(plansFor(t, {})).toEqual([]);
    const plans = plansFor(t, { bunty: 1, ritika: 3, sameer: 2 });
    expect(plans).toHaveLength(2);
    expect(new Set(plans.map((p) => p.friend)).size).toBe(2);
    expect(plansFor(t, { bunty: 1 }).every((p) => p.friend === "bunty")).toBe(true);
    for (const p of plans) expect(planById(p.planId)).toEqual(p);
  });

  it("refuses plan ids that are not a template on a Saturday", () => {
    expect(planById("hauz-khas@2027-4-8")).toBeUndefined();
    expect(planById("nope@2027-4-10")).toBeUndefined();
    expect(planById("hauz-khas")).toBeUndefined();
    expect(planById("chandni-parathe@2027-4-10")?.dateKey).toBe("2027-4-11");
  });

  it("is kept by being there on the day, in the window", () => {
    const plan = planById("hauz-khas@2027-4-10");
    if (!plan) throw new Error("no plan");
    const sat = { year: 2027, month: 4, day: 10 };
    expect(checkPlanAttendance(plan, { ...sat, hour: 18 }, "station:hauz-khas")).toBeNull();
    expect(checkPlanAttendance(plan, { ...sat, hour: 18 }, "station:rajiv-chowk")).toBe("wrong_place");
    expect(checkPlanAttendance(plan, { ...sat, hour: 12 }, "station:hauz-khas")).toBe("wrong_hour");
    expect(checkPlanAttendance(plan, { year: 2027, month: 4, day: 9, hour: 18 }, "station:hauz-khas")).toBe(
      "not_today",
    );
    expect(checkPlanAttendance(plan, { year: 2027, month: 4, day: 11, hour: 18 }, "station:hauz-khas")).toBe(
      "plan_over",
    );
    expect(planOpen(plan, { year: 2027, month: 4, day: 9, hour: 23 })).toBe(true);
    expect(planWhen(plan)).toBe("Saturday 17:00-23:00");
  });

  it("has the Delhi weekend outings", () => {
    const ids = PLAN_TEMPLATES.map((p) => p.id);
    for (const id of [
      "hauz-khas",
      "majnu-ka-tilla",
      "sunder-nursery",
      "murthal",
      "lodhi-garden",
      "chandni-parathe",
      "dilli-haat",
      "akshardham",
    ])
      expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every outing a scene with the friend and a bill at believable prices", () => {
    for (const p of PLAN_TEMPLATES) {
      expect(
        p.scene.some((l) => l.who === "friend"),
        p.id,
      ).toBe(true);
      // A day out for two in Delhi: more than a cutting chai, less than a month's rent.
      expect(billTotal(p), p.id).toBeGreaterThanOrEqual(100);
      expect(billTotal(p), p.id).toBeLessThanOrEqual(2500);
      if (p.bill.emblem) expect(EMBLEM_ORDER, p.id).toContain(p.bill.emblem);
    }
  });

  it("runs the Murthal paratha run late on Saturday night, to midnight", () => {
    const murthal = planById("murthal@2027-4-10");
    if (!murthal) throw new Error("no plan");
    expect(planWhen(murthal)).toBe("Saturday 22:00-00:00");
    const sat = { year: 2027, month: 4, day: 10 };
    expect(checkPlanAttendance(murthal, { ...sat, hour: 23 }, "station:samaypur-badli")).toBeNull();
    expect(checkPlanAttendance(murthal, { ...sat, hour: 21 }, "station:samaypur-badli")).toBe("wrong_hour");
    expect(murthal.bill.emblem).toBe("sohnasadak");
  });
});

describe("splitting the bill", () => {
  it("halves it, the Player's share rounded up to the rupee", () => {
    expect(splitBill(900)).toEqual({ total: 900, share: 450, payerCovers: 450 });
    expect(splitBill(901)).toEqual({ total: 901, share: 451, payerCovers: 450 });
    expect(splitBill(100, 3)).toEqual({ total: 100, share: 34, payerCovers: 32 });
  });

  it("charges the Player half of an outing", () => {
    const hkv = planById("hauz-khas@2027-4-10");
    if (!hkv) throw new Error("no plan");
    expect(billTotal(hkv)).toBe(900);
    expect(outingShare(hkv)).toBe(450);
  });
});

describe("skipping a plan", () => {
  it("costs a little Friendship, more after saying yes", () => {
    expect(skipPenalty("none")).toBe(SKIP_POINTS);
    expect(skipPenalty("accepted")).toBe(BAIL_POINTS);
    expect(BAIL_POINTS).toBeGreaterThan(SKIP_POINTS);
    expect(skipPenalty("done")).toBeNull();
    expect(skipPenalty("skipped")).toBeNull();
  });
});

describe("friends out on their outings", () => {
  it("finds the friend at the outing's place in its window on its weekday", () => {
    expect(onOutingHere("ritika", { place: "station:hauz-khas", hour: 18, weekday: 6 })).toBe(true);
    expect(onOutingHere("ritika", { place: "station:hauz-khas", hour: 18, weekday: 5 })).toBe(false);
    expect(onOutingHere("ritika", { place: "station:hauz-khas", hour: 12, weekday: 6 })).toBe(false);
    expect(onOutingHere("bunty", { place: "station:hauz-khas", hour: 18, weekday: 6 })).toBe(false);
    expect(onOutingHere("sameer", { place: "station:samaypur-badli", hour: 23, weekday: 6 })).toBe(true);
  });
});

describe("the outing on now", () => {
  it("is the accepted plan with that friend, on its day and in its window", () => {
    const hkv = planById("hauz-khas@2027-4-10");
    const pwg = planById("chandni-parathe@2027-4-10");
    if (!hkv || !pwg) throw new Error("no plan");
    const plans = [
      { ...hkv, status: "accepted" as const },
      { ...pwg, status: "none" as const },
    ];
    const sat = { year: 2027, month: 4, day: 10 };
    expect(outingNow(plans, "ritika", { ...sat, hour: 18 })?.id).toBe("hauz-khas");
    expect(outingNow(plans, "ritika", { ...sat, hour: 12 })).toBeUndefined();
    expect(outingNow(plans, "ritika", { year: 2027, month: 4, day: 11, hour: 18 })).toBeUndefined();
    // Not said yes to: meeting Bunty is just meeting Bunty.
    expect(outingNow(plans, "bunty", { year: 2027, month: 4, day: 11, hour: 9 })).toBeUndefined();
  });
});
