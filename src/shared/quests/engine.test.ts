import { describe, expect, it } from "vitest";
import { NPC_SPRITES } from "../world/tiles";
import {
  actCounts,
  checkProof,
  inSeason,
  inWindow,
  questDayKey,
  questGiversAt,
  questPlaceKey,
  questsAt,
  reachableFrom,
  visitReached,
} from "./engine";
import { questById, quests } from "./quests";

describe("inWindow", () => {
  it("is from inclusive to exclusive", () => {
    expect(inWindow({ from: 17, to: 21 }, 17)).toBe(true);
    expect(inWindow({ from: 17, to: 21 }, 20.99)).toBe(true);
    expect(inWindow({ from: 17, to: 21 }, 21)).toBe(false);
    expect(inWindow({ from: 17, to: 21 }, 9)).toBe(false);
  });

  it("wraps past midnight", () => {
    expect(inWindow({ from: 22, to: 2 }, 23)).toBe(true);
    expect(inWindow({ from: 22, to: 2 }, 1)).toBe(true);
    expect(inWindow({ from: 22, to: 2 }, 12)).toBe(false);
  });
});

describe("questGiversAt", () => {
  it("offers the ITO jam in the evening", () => {
    const at = questGiversAt({ kind: "station", id: "ito" }, null, 18);
    expect(at.map((g) => g.questId)).toContain("ito-evening-jam");
    expect(at.find((g) => g.questId === "ito-evening-jam")?.sprite).toBe(NPC_SPRITES.guard);
  });

  it("offers nothing outside the hours or at the wrong place", () => {
    expect(questGiversAt({ kind: "station", id: "ito" }, null, 9)).toEqual([]);
    expect(questGiversAt({ kind: "station", id: "rithala" }, null, 18)).toEqual([]);
  });

  it("keeps kinds apart: station ito is not hub ito", () => {
    expect(questsAt({ kind: "hub", id: "ito" }, null, 18)).toEqual([]);
  });

  it("only offers a street giver in the street, not in a Zone", () => {
    expect(questGiversAt({ kind: "station", id: "ito" }, "india-gate", 18)).toEqual([]);
  });
});

describe("checkProof", () => {
  const jam = questById("ito-evening-jam")?.objective;
  const visit = questById("tourist-india-gate")?.objective;
  const act = questById("gk-stray-dogs-feed")?.objective;
  const choice = questById("lajpat-parking-dispute")?.objective;
  if (!jam || !visit || !act || !choice) throw new Error("fixtures missing");

  it("minigame needs the pass score", () => {
    expect(checkProof(jam, { score: 54 }, "x")).toBe("score_too_low");
    expect(checkProof(jam, { score: 55 }, "x")).toBeNull();
    expect(checkProof(jam, {}, "x")).toBe("bad_proof");
  });

  it("visit needs the Player at the target place", () => {
    expect(checkProof(visit, {}, "station:rajiv-chowk")).toBe("wrong_place");
    expect(checkProof(visit, {}, "station:central-secretariat")).toBeNull();
  });

  it("act needs the count", () => {
    expect(checkProof(act, { count: 2 }, "x")).toBe("not_enough");
    expect(checkProof(act, { count: 3 }, "x")).toBeNull();
  });

  it("choice needs a right option", () => {
    expect(checkProof(choice, { choice: 1 }, "x")).toBe("wrong_choice");
    expect(checkProof(choice, { choice: 0 }, "x")).toBeNull();
    expect(checkProof(choice, { choice: 9 }, "x")).toBe("wrong_choice");
    expect(checkProof(choice, { choice: 0.5 }, "x")).toBe("bad_proof");
  });
});

describe("matching the world", () => {
  it("counts only the right act on the right animal", () => {
    const act = questById("gk-stray-dogs-feed")?.objective;
    if (!act) throw new Error("fixture");
    expect(actCounts(act, "feed", "dog")).toBe(true);
    expect(actCounts(act, "pet", "dog")).toBe(false);
    expect(actCounts(act, "feed", "cow")).toBe(false);
  });

  it("completes a visit in the named Zone only", () => {
    const visit = questById("tourist-india-gate")?.objective;
    if (!visit) throw new Error("fixture");
    const place = { kind: "station", id: "central-secretariat" } as const;
    expect(visitReached(visit, place, "india-gate")).toBe(true);
    expect(visitReached(visit, place, null)).toBe(false);
    expect(visitReached(visit, { kind: "station", id: "ito" }, "india-gate")).toBe(false);
  });

  it("builds keys", () => {
    expect(questPlaceKey({ kind: "hub", id: "ito" })).toBe("hub:ito");
    expect(questDayKey({ year: 2027, month: 4, day: 8 })).toBe("2027-4-8");
  });
});

describe("water quests", () => {
  it("only turn up while water is short, April to July", () => {
    const place = { kind: "area", id: "ghaziabad-indirapuram" } as const;
    const ids = (month: number | null) => questGiversAt(place, null, 7, [], month).map((g) => g.questId);
    expect(ids(3)).not.toContain("indirapuram-tanker");
    expect(ids(4)).toContain("indirapuram-tanker");
    expect(ids(7)).toContain("indirapuram-tanker");
    expect(ids(8)).not.toContain("indirapuram-tanker");
    expect(ids(null)).not.toContain("indirapuram-tanker");
    expect(inSeason({ waterShort: true }, [], 5)).toBe(true);
    expect(inSeason({ waterShort: true }, [], 12)).toBe(false);
  });
});

describe("festival quests", () => {
  it("only turn up while their festival is on", () => {
    const place = { kind: "hub", id: "connaught-place" } as const;
    expect(questGiversAt(place, null, 12).map((g) => g.questId)).not.toContain("diwali-gift-budget");
    expect(questGiversAt(place, null, 12, ["diwali"]).map((g) => g.questId)).toContain("diwali-gift-budget");
    expect(inSeason({}, [])).toBe(true);
    expect(inSeason({ festival: "holi" }, ["diwali"])).toBe(false);
  });

  it("cover most festivals, kindly", () => {
    const festive = quests.filter((q) => q.festival);
    expect(new Set(festive.map((q) => q.festival)).size).toBeGreaterThanOrEqual(12);
    for (const q of festive) expect(JSON.stringify(q).toLowerCase()).not.toMatch(/aqi|smog|gas chamber|pollution/);
  });

  it("offers Area quests only to the people who live in that Area", () => {
    expect(reachableFrom({ place: "area:shahdara" }, "shahdara")).toBe(true);
    expect(reachableFrom({ place: "area:shahdara" }, "laxmi-nagar")).toBe(false);
    expect(reachableFrom({ place: "station:ito" }, "laxmi-nagar")).toBe(true);
  });
});
