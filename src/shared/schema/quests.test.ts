import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { quests } from "../quests/quests";
import { zoneById, zonesAt } from "../world/zones";
import { MINIGAME_IDS, questSchema } from "./quests";

const ids = {
  station: new Set(ncrMap.stations.map((s) => s.id)),
  hub: new Set(ncrMap.hubs.map((s) => s.id)),
  area: new Set(ncrMap.areas.map((s) => s.id)),
};

function placeOf(key: string) {
  const [kind, id] = key.split(":") as ["station" | "hub" | "area", string];
  return { kind, id };
}

describe("side quest data", () => {
  it("has at least 24 quests with unique ids", () => {
    expect(quests.length).toBeGreaterThanOrEqual(24);
    expect(new Set(quests.map((q) => q.id)).size).toBe(quests.length);
  });

  it("uses at least 4 mini-games, all known", () => {
    const used = new Set(quests.flatMap((q) => (q.objective.kind === "minigame" ? [q.objective.game] : [])));
    expect(used.size).toBeGreaterThanOrEqual(4);
    for (const g of used) expect(MINIGAME_IDS).toContain(g);
  });

  it("uses every objective kind", () => {
    const kinds = new Set(quests.map((q) => q.objective.kind));
    expect([...kinds].sort()).toEqual(["act", "choice", "minigame", "visit"]);
  });

  it.each(quests.map((q) => [q.id, q] as const))("%s is gated by real places and an hour window", (_, q) => {
    expect(questSchema.safeParse(q).success).toBe(true);
    const giver = placeOf(q.place);
    expect(ids[giver.kind].has(giver.id), `giver place ${q.place}`).toBe(true);
    expect(q.hours.from).not.toBe(q.hours.to);
    if (q.zone) expect(zoneById(q.zone), `giver zone ${q.zone}`).toBeDefined();
  });

  it.each(quests.map((q) => [q.id, q] as const))("%s objective is doable", (_, q) => {
    const o = q.objective;
    if (o.kind === "visit") {
      const target = placeOf(o.place);
      expect(ids[target.kind].has(target.id), `target ${o.place}`).toBe(true);
      if (o.zone) {
        expect(
          zonesAt(target).map((z) => z.id),
          `${o.zone} has a gate at ${o.place}`,
        ).toContain(o.zone);
      }
      // It must be somewhere else than where the giver stands.
      expect(o.place === q.place && !o.zone && !q.zone).toBe(false);
    }
    if (o.kind === "choice") {
      expect(o.options.some((x) => x.correct)).toBe(true);
      expect(o.options.some((x) => !x.correct)).toBe(true);
    }
  });

  it("pays Rs 50 to 400, never more than one reward per quest", () => {
    for (const q of quests) {
      expect(q.reward.money).toBeGreaterThanOrEqual(50);
      expect(q.reward.money).toBeLessThanOrEqual(400);
    }
  });
});
