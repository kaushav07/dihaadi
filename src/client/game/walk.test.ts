import { describe, expect, it } from "vitest";
import { generateStreet } from "../../shared/world/street";
import { walkArrivalDoor, walkRefusal } from "./walk";

describe("walkArrivalDoor", () => {
  it("brings the Player in through the exit that leads back where they came from", () => {
    const s = generateStreet({ kind: "area", id: "defence-colony" });
    const i = walkArrivalDoor(s.doors, "area:lajpat-nagar");
    expect(i).not.toBeNull();
    expect(s.doors[i ?? -1]?.walk).toBe("area:lajpat-nagar");
  });

  it("has no door for a street with no exit back", () => {
    const s = generateStreet({ kind: "station", id: "rithala" });
    expect(walkArrivalDoor(s.doors, "area:lajpat-nagar")).toBeNull();
  });
});

describe("walkRefusal", () => {
  it("says why the Player cannot walk on, in the street's voice", () => {
    expect(walkRefusal("in_transit")).toMatch(/raaste/i);
    expect(walkRefusal("in_class")).toMatch(/class/i);
    expect(walkRefusal("something_new")).toBeTruthy();
  });
});
