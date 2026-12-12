import { describe, expect, it } from "vitest";
import { LOCAL_KINDS, LOCAL_SPRITES, localCount, localLineSet, localsFor } from "./locals";
import { generateNeighbourhood, type StreetPlace } from "./neighbourhood";
import { npcCharacter } from "./npc-lines";
import { NPC_SPRITE_COUNT } from "./tiles";

const localsOn = (place: StreetPlace) =>
  generateNeighbourhood(place)
    .npcs.filter((n) => n.lineSetId.startsWith("local."))
    .map((n) => n.lineSetId);

describe("localsFor", () => {
  it("puts each area's own people on its streets", () => {
    expect(localsFor({ kind: "hub", id: "chandni-chowk" })).toEqual(
      expect.arrayContaining(["rickshaw-wallah", "porter"]),
    );
    expect(localsFor({ kind: "area", id: "mukherjee-nagar" })).toEqual(["aspirant", "coaching-tout"]);
    expect(localsFor({ kind: "area", id: "rajouri-garden" })).toEqual(["gym-bro", "punjabi-aunty"]);
    expect(localsFor({ kind: "hub", id: "cyber-city" })).toEqual(["techie", "chai-break"]);
    expect(localsFor({ kind: "hub", id: "noida-sector-62" })).toEqual(["techie", "chai-break"]);
    expect(localsFor({ kind: "station", id: "vishwa-vidyalaya" })).toContain("du-student");
  });

  it("sends office folk out on a chai break near any office, and techies to the tech districts", () => {
    expect(localsFor({ kind: "hub", id: "ito" })).toEqual(["chai-break"]);
    expect(localsFor({ kind: "hub", id: "mg-road" })).toEqual(["techie", "chai-break"]);
  });

  it("leaves a quiet colony with nobody special", () => {
    expect(localsFor({ kind: "area", id: "saket" })).toEqual([]);
    expect(localCount(0, 0.9)).toBe(0);
  });

  it("gives every local a sheet in npcs.png and a set of lines", () => {
    for (const kind of LOCAL_KINDS) {
      expect(LOCAL_SPRITES[kind]).toBeLessThan(NPC_SPRITE_COUNT);
      expect(npcCharacter(localLineSet(kind))?.lines.length, kind).toBeGreaterThanOrEqual(5);
    }
    expect(new Set(Object.values(LOCAL_SPRITES)).size).toBe(LOCAL_KINDS.length);
  });
});

describe("locals in street generation", () => {
  it("walks Chandni Chowk with rickshaw wallahs and porters", () => {
    const ids = localsOn({ kind: "hub", id: "chandni-chowk" });
    expect(ids).toContain("local.rickshaw-wallah");
    expect(ids).toContain("local.porter");
  });

  it("puts aspirants in Mukherjee Nagar and Punjabi aunties in Rajouri Garden", () => {
    expect(localsOn({ kind: "area", id: "mukherjee-nagar" })).toContain("local.aspirant");
    expect(localsOn({ kind: "area", id: "rajouri-garden" })).toContain("local.punjabi-aunty");
    expect(localsOn({ kind: "hub", id: "cyber-city" })).toContain("local.techie");
  });

  it("is deterministic and adds nobody to a street without locals", () => {
    expect(localsOn({ kind: "area", id: "mukherjee-nagar" })).toEqual(
      localsOn({ kind: "area", id: "mukherjee-nagar" }),
    );
    expect(localsOn({ kind: "area", id: "saket" })).toEqual([]);
  });

  it("keeps everyone else where they stood", () => {
    const place = { kind: "area" as const, id: "rajouri-garden" };
    const others = generateNeighbourhood(place).npcs.filter((n) => !n.lineSetId.startsWith("local."));
    expect(others.length).toBeGreaterThan(0);
    // Locals are added last, after everyone else.
    const all = generateNeighbourhood(place).npcs;
    expect(all.slice(0, others.length)).toEqual(others);
  });
});
