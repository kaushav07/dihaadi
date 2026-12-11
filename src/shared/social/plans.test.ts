import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { checkPlanAttendance, PLAN_TEMPLATES, planById, planOpen, plansFor, planWhen, weekendOf } from "./plans";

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
    expect(planWhen(plan)).toBe("Saturday 16:00-22:00");
  });
});
