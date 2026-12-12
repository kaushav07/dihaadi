import { describe, expect, it } from "vitest";
import { shopForNpc } from "../shop";
import { expectPlayable } from "./expect-playable";
import { dressIndiaGate, ICE_CREAM_CART, indiaGateOuting, SUNDAY_CROWD } from "./india-gate";
import { T } from "./tiles";
import { generateZone } from "./zone";

const lawns = () => {
  const map = generateZone("india-gate");
  if (!map) throw new Error("no India Gate");
  return map;
};

describe("indiaGateOuting", () => {
  it("is Sunday morning and Sunday evening, nothing else", () => {
    expect(indiaGateOuting(0, 8)).toBe("morning");
    expect(indiaGateOuting(0, 18)).toBe("evening");
    expect(indiaGateOuting(0, 13)).toBeNull();
    expect(indiaGateOuting(0, 2)).toBeNull();
    expect(indiaGateOuting(3, 18)).toBeNull();
    expect(indiaGateOuting(6, 8)).toBeNull();
  });
});

describe("the India Gate lawns", () => {
  it("sell ice cream from every cart, any day", () => {
    const map = lawns();
    const sellers = map.npcs.filter((n) => shopForNpc(n) === ICE_CREAM_CART);
    expect(sellers.length).toBeGreaterThanOrEqual(2);
    expect(map.deco.filter((t) => t === T.thandiCart).length).toBe(sellers.length);
  });
});

describe("dressIndiaGate", () => {
  it("fills the lawns on a Sunday evening: families, carts, balloons, boats", () => {
    const base = lawns();
    const sunday = dressIndiaGate(base, "evening");
    const count = (m: typeof base, f: (n: (typeof base.npcs)[number]) => boolean) => m.npcs.filter(f).length;
    expect(count(sunday, (n) => n.lineSetId === "zone.family")).toBeGreaterThanOrEqual(
      count(base, (n) => n.lineSetId === "zone.family") + SUNDAY_CROWD.evening.families - 2,
    );
    expect(count(sunday, (n) => shopForNpc(n) === ICE_CREAM_CART)).toBeGreaterThan(
      count(base, (n) => shopForNpc(n) === ICE_CREAM_CART),
    );
    expect(count(sunday, (n) => n.lineSetId === "zone.balloon")).toBeGreaterThan(
      count(base, (n) => n.lineSetId === "zone.balloon"),
    );
    expect(sunday.deco.filter((t) => t === T.boat).length).toBeGreaterThan(
      base.deco.filter((t) => t === T.boat).length,
    );
    expect(sunday.signs.some((s) => s.text.startsWith("Boat Club"))).toBe(true);
  });

  it("has joggers and walkers in the morning, fewer picnics", () => {
    const morning = dressIndiaGate(lawns(), "morning");
    const evening = dressIndiaGate(lawns(), "evening");
    const joggers = (m: typeof morning) => m.npcs.filter((n) => n.lineSetId === "zone.jogger").length;
    expect(joggers(morning)).toBeGreaterThan(joggers(evening));
  });

  it("is the same every time and still walkable", () => {
    const a = dressIndiaGate(lawns(), "evening");
    expect(a).toEqual(dressIndiaGate(lawns(), "evening"));
    expectPlayable(a, "india-gate sunday evening");
    expectPlayable(dressIndiaGate(lawns(), "morning"), "india-gate sunday morning");
  });

  it("keeps every door where it was", () => {
    const base = lawns();
    expect(dressIndiaGate(base, "evening").doors).toEqual(base.doors);
  });
});
