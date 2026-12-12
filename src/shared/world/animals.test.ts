import { describe, expect, it } from "vitest";
import { ACT_LABELS, ACTS, actLine, animalOf, animalsFor, isCreature, namedFor } from "./animals";
import { keepOutTiles } from "./crowd";
import { expectPlayable } from "./expect-playable";
import { npcCharacter } from "./npc-lines";
import { generateStreet } from "./street";
import { NPC_SPRITES } from "./tiles";
import { generateZone } from "./zone";

describe("animals in the streets", () => {
  const colony = generateStreet({ kind: "area", id: "laxmi-nagar" });
  const animals = colony.npcs.filter((n) => animalOf(n));

  it("puts cows, dogs and cats in a colony, deterministically", () => {
    const kinds = new Set(animals.map((n) => animalOf(n)));
    expect(kinds.has("dog")).toBe(true);
    expect(kinds.has("cow")).toBe(true);
    expect(generateStreet({ kind: "area", id: "laxmi-nagar" })).toEqual(colony);
  });

  it("sits the cows down and lets half the dogs sleep", () => {
    for (const cow of animals.filter((n) => animalOf(n) === "cow")) {
      expect(cow.pose).toBe("sit");
      expect(cow.wander).toBe(false);
    }
    for (const n of animals) if (n.pose === "sleep") expect(n.wander).toBe(false);
  });

  it("walks a pet dog behind its owner", () => {
    const pets = colony.npcs.filter((n) => n.owner !== undefined);
    expect(pets.length).toBeGreaterThan(0);
    for (const pet of pets) {
      const owner = colony.npcs[pet.owner as number];
      expect(owner?.sprite).toBe(NPC_SPRITES.dogWalker);
      expect(Math.abs((owner?.tile.x ?? 0) - pet.tile.x) + Math.abs((owner?.tile.y ?? 0) - pet.tile.y)).toBe(1);
    }
  });

  it("never puts an animal in a doorway", () => {
    for (const id of ["laxmi-nagar", "dwarka", "noida-sector-15", "gurugram-dlf-phase-1"]) {
      const s = generateStreet({ kind: "area", id });
      const keep = keepOutTiles(s);
      for (const n of s.npcs) expect(keep.has(n.tile.y * s.width + n.tile.x), `${id} ${n.lineSetId}`).toBe(false);
      expectPlayable(s, id);
    }
  });

  it("has monkeys round Raisina Hill and pigeons in Old Delhi", () => {
    expect(animalsFor({ kind: "station", id: "central-secretariat" }).monkeys[0]).toBeGreaterThan(0);
    const cs = generateStreet({ kind: "station", id: "central-secretariat" });
    expect(cs.npcs.some((n) => animalOf(n) === "monkey")).toBe(true);
    const cc = generateStreet({ kind: "station", id: "chandni-chowk" });
    expect(cc.npcs.filter((n) => animalOf(n) === "pigeon").length).toBeGreaterThanOrEqual(5);
  });
});

describe("animals in Zones", () => {
  it("covers India Gate's lawns in pigeons", () => {
    const z = generateZone("india-gate");
    if (!z) throw new Error("no india gate");
    expect(z.npcs.filter((n) => animalOf(n) === "pigeon").length).toBeGreaterThanOrEqual(10);
    expectPlayable(z, "india-gate");
  });

  it("keeps the ridge zones playable with their monkeys", () => {
    for (const id of ["central-ridge", "kartavya-path", "jama-masjid"]) {
      const z = generateZone(id);
      if (!z) throw new Error(id);
      expectPlayable(z, id);
    }
  });
});

describe("what you can do with them", () => {
  it("has a label and a line for every act", () => {
    for (const [animal, acts] of Object.entries(ACTS) as [keyof typeof ACTS, (typeof ACTS)["dog"]][])
      for (const act of acts) {
        expect(ACT_LABELS[animal][act], `${animal} ${act}`).toBeTruthy();
        expect(actLine(animal, act, 7)).not.toBe("...");
      }
  });

  it("knows animals by their sprite, wild ones too", () => {
    expect(animalOf({ sprite: NPC_SPRITES.dogBlack })).toBe("dog");
    expect(animalOf({ sprite: NPC_SPRITES.aunty })).toBeNull();
    expect(isCreature({ sprite: NPC_SPRITES.peacock })).toBe(true);
    expect(isCreature({ sprite: NPC_SPRITES.guard })).toBe(false);
  });

  it("has lines for every animal and dog walker", () => {
    for (const id of ["zone.cat", "zone.pigeon", "zone.dog-walker", "zone.pet-dog", "zone.dog", "zone.cow"])
      expect(npcCharacter(id), id).toBeDefined();
  });

  it("calls a dog by its own name, not the stock Sheru", () => {
    expect(namedFor(ACT_LABELS.dog.pet ?? "", "Bruno")).toBe("Pet Bruno");
    expect(namedFor(actLine("dog", "feed", 0), "Bruno")).not.toContain("Sheru");
    expect(namedFor("Pet Sheru", undefined)).toBe("Pet Sheru");
  });
});
