import { describe, expect, it } from "vitest";
import { questGiversAt } from "../quests/engine";
import { expectPlayable } from "./expect-playable";
import { placeGivers } from "./givers";
import { npcCharacter } from "./npc-lines";
import { generateStreet } from "./street";

describe("placeGivers", () => {
  const ito = generateStreet({ kind: "station", id: "ito" });
  const givers = questGiversAt({ kind: "station", id: "ito" }, null, 18);

  it("puts each giver near the arrival, playable and out of doorways", () => {
    expect(givers.length).toBeGreaterThan(0);
    const s = placeGivers(ito, givers);
    const placed = s.npcs.filter((n) => n.quest);
    expect(placed.map((n) => n.quest)).toEqual(givers.map((g) => g.questId));
    for (const n of placed) {
      expect(Math.max(Math.abs(n.tile.x - s.spawn.x), Math.abs(n.tile.y - s.spawn.y))).toBeLessThan(12);
      expect(n.wander).toBe(false);
    }
    expectPlayable(s, "ito + givers");
    expect(npcCharacter("zone.quest-giver")).toBeDefined();
  });

  it("is deterministic and leaves a map without givers alone", () => {
    expect(placeGivers(ito, givers)).toEqual(placeGivers(ito, givers));
    expect(placeGivers(ito, [])).toBe(ito);
  });
});
