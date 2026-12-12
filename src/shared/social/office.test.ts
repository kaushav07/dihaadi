import { describe, expect, it } from "vitest";
import { T } from "../world/tiles";
import { friendById } from "./friends";
import { chaiPoint, friendsLeaving, officeFriends, streetFriends } from "./office";

// 2027-03-03 is a Wednesday (3); Saturday is 6.
describe("friends at the office", () => {
  it("has Ritika at the office in work hours on weekdays only", () => {
    expect(officeFriends("cyber-city", 11, 3).map((f) => f.id)).toEqual(["ritika"]);
    expect(officeFriends("cyber-city", 20, 3)).toEqual([]);
    expect(officeFriends("cyber-city", 11, 6)).toEqual([]);
  });

  it("sends a seated friend home when her hours end, and keeps the rest", () => {
    expect(friendsLeaving(["ritika"], "cyber-city", 18.9, 3)).toEqual([]);
    expect(friendsLeaving(["ritika"], "cyber-city", 19.05, 3)).toEqual(["ritika"]);
    expect(friendsLeaving(["ritika", "sameer"], "noida-sector-62", 19.5, 3)).toEqual(["ritika"]);
  });

  it("puts Sameer in a Noida office in the evening, after the office buddy", () => {
    expect(officeFriends("noida-sector-62", 18, 3).map((f) => f.id)).toEqual(["ritika", "sameer"]);
  });

  it("keeps the office buddy out of the hub's street, not out of other streets", () => {
    const ritika = friendById("ritika");
    const sameer = friendById("sameer");
    if (!ritika || !sameer) throw new Error("friends missing");
    expect(streetFriends([ritika, sameer], "hub:noida-sector-62").map((f) => f.id)).toEqual(["sameer"]);
    expect(streetFriends([sameer], "area:laxmi-nagar").map((f) => f.id)).toEqual(["sameer"]);
  });

  it("lays out a chai point by the spawn with the office buddy at the counter", () => {
    const point = chaiPoint({ x: 10, y: 11 }, ["ritika", "sameer"]);
    expect(point.furniture.find((f) => f.id === T.chaiCounter)?.tile).toEqual({ x: 17, y: 12 });
    expect(point.seats).toEqual([
      { friendId: "ritika", tile: { x: 17, y: 11 }, seat: T.addaStool },
      { friendId: "sameer", tile: { x: 15, y: 11 }, seat: T.addaChair },
    ]);
    const all = [...point.furniture.map((f) => f.tile), ...point.seats.map((s) => s.tile)];
    expect(new Set(all.map((t) => `${t.x},${t.y}`)).size).toBe(all.length);
  });
});
