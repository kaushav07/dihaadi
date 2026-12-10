import { describe, expect, it } from "vitest";
import { expectPlayable } from "./expect-playable";
import { generateLandmark, layoutOf } from "./landmark";
import { npcCharacter } from "./npc-lines";
import { NPC_SPRITES, T } from "./tiles";
import { generateZone } from "./zone";
import { landmarks, zones } from "./zones";

function landmark(id: string) {
  const l = landmarks.find((x) => x.id === id);
  if (!l) throw new Error(`no landmark ${id}`);
  return l;
}

const count = (tiles: number[], tile: number) => tiles.filter((t) => t === tile).length;

describe("generateLandmark", () => {
  it("is deterministic", () => {
    for (const id of ["india-gate", "asola-bhatti-wildlife-sanctuary", "sanjay-lake"])
      expect(generateLandmark(landmark(id))).toEqual(generateLandmark(landmark(id)));
  });

  it("picks a layout by category", () => {
    expect(layoutOf(landmark("india-gate"))).toBe("boulevard");
    expect(layoutOf(landmark("red-fort"))).toBe("fort");
    expect(layoutOf(landmark("humayuns-tomb"))).toBe("monument");
    expect(layoutOf(landmark("sanjay-lake"))).toBe("lake");
    expect(layoutOf(landmark("sunder-nursery"))).toBe("garden");
    expect(layoutOf(landmark("central-ridge"))).toBe("wild");
    expect(layoutOf(landmark("gurudwara-bangla-sahib"))).toBe("shrine");
    expect(layoutOf(landmark("yamuna-ghats-old-delhi"))).toBe("ghat");
    expect(layoutOf(landmark("signature-bridge"))).toBe("bridge");
  });

  it("makes India Gate an arch with the flame, lawns, boats, ice-cream and balloons", () => {
    const m = generateLandmark(landmark("india-gate"));
    expect(m.labels.map((l) => l.text)).toContain("India Gate");
    for (const t of [T.eternalFlame, T.boat, T.iceCreamCart, T.balloons, T.archway])
      expect(m.deco.includes(t), String(t)).toBe(true);
    expect(m.npcs.some((n) => n.lineSetId === "zone.ice-cream")).toBe(true);
    expect(m.npcs.some((n) => n.lineSetId === "zone.balloon")).toBe(true);
  });

  it("makes a wild place big, with tall grass, trails, trees and animals", () => {
    const m = generateLandmark(landmark("asola-bhatti-wildlife-sanctuary"));
    expect(m.width * m.height).toBeGreaterThan(40 * 32);
    expect(count(m.ground, T.tallGrass)).toBeGreaterThan(30);
    expect(count(m.ground, T.dirtTrail)).toBeGreaterThan(60);
    expect(count(m.build, T.denseTrees)).toBeGreaterThan(300);
    const animals = m.npcs.filter((n) => n.sprite >= NPC_SPRITES.peacock && n.sprite <= NPC_SPRITES.cow);
    expect(animals.length).toBeGreaterThanOrEqual(8);
    expect(m.npcs.some((n) => n.lineSetId === "zone.nilgai")).toBe(true);
  });

  it("puts water, a jetty and boats in a lake", () => {
    const m = generateLandmark(landmark("sanjay-lake"));
    expect(count(m.ground, T.lakeWater)).toBeGreaterThan(100);
    expect(count(m.ground, T.jetty)).toBeGreaterThan(0);
    expect(m.deco.includes(T.boat)).toBe(true);
    expect(m.npcs.some((n) => n.lineSetId === "zone.duck")).toBe(true);
  });

  it("walls a fort in ramparts and names its sights", () => {
    const m = generateLandmark(landmark("red-fort"));
    expect(m.build[1]).toBe(T.rampart);
    expect(m.labels.map((l) => l.text)).toContain("Lahori Gate entry");
  });

  it("turns a place's features into signs and a guide's lines", () => {
    const l = landmark("humayuns-tomb");
    const m = generateLandmark(l);
    for (const f of l.features)
      expect(
        m.signs.some((s) => s.text.startsWith(f)),
        f,
      ).toBe(true);
    const guide = m.npcs.find((n) => n.lineSetId === "zone.guide");
    expect(guide?.lines?.[0]).toContain(l.features[0] as string);
  });

  it("is playable for every landmark and market zone", () => {
    for (const z of zones) {
      const m = generateZone(z.id);
      if (!m) throw new Error(z.id);
      expectPlayable(m, z.id);
      expect(m.doors.filter((d) => d.target === "exit")).toHaveLength(1);
      expect(m.labels[0]?.text, z.id).toBe(z.name);
      for (const npc of m.npcs)
        expect(npc.lines ?? npcCharacter(npc.lineSetId), `${z.id} ${npc.lineSetId}`).toBeDefined();
    }
  });
});
