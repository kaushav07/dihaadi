import { describe, expect, it } from "vitest";
import { ncrMap } from "../map";
import { generateNeighbourhood } from "./neighbourhood";
import { npcCharacter, npcLines } from "./npc-lines";

describe("npc lines", () => {
  it("has every character the brief asks for", () => {
    expect(Object.keys(npcLines.residential).sort()).toEqual([
      "aunty",
      "chaiwala",
      "gully-kids",
      "kirana-uncle",
      "pg-roommate",
      "sabziwala",
    ]);
    expect(Object.keys(npcLines.office).sort()).toEqual([
      "candidate",
      "canteen",
      "employee",
      "hr",
      "intern",
      "manager",
      "meeting",
      "security-guard",
      "trainer",
    ]);
    expect(Object.keys(npcLines.station).sort()).toEqual(["commuter", "guard", "ticket-counter"]);
    expect(Object.keys(npcLines.venue).sort()).toEqual([
      "barista",
      "bartender",
      "bookseller",
      "cashier",
      "chemist",
      "concierge",
      "customer",
      "dhaba-owner",
      "guest",
      "halwai",
      "mother-dairy",
      "receptionist",
      "shopkeeper",
      "shopper",
      "usher",
      "waiter",
    ]);
  });

  it("has people and animals for markets and landmarks", () => {
    for (const id of ["shopper", "tourist", "guard", "jogger", "peacock", "monkey", "nilgai", "duck", "sevadar"])
      expect(npcLines.zone[id], id).toBeDefined();
    expect(npcCharacter("zone.peacock")?.name).toBe("Mor");
  });

  it("finds characters by line set id", () => {
    expect(npcCharacter("office.hr")?.name).toBe("HR");
    expect(npcCharacter("office.nobody")).toBeUndefined();
    expect(npcCharacter("moon.hr")).toBeUndefined();
  });

  it("has lines for every NPC the generator places", () => {
    const places = [
      ...ncrMap.areas.map((a) => ({ kind: "area" as const, id: a.id })),
      ...ncrMap.hubs.map((h) => ({ kind: "hub" as const, id: h.id })),
      ...ncrMap.stations.slice(0, 40).map((s) => ({ kind: "station" as const, id: s.id })),
    ];
    for (const place of places)
      for (const npc of generateNeighbourhood(place, { isHomeArea: true }).npcs)
        expect(npcCharacter(npc.lineSetId), npc.lineSetId).toBeDefined();
  });
});
