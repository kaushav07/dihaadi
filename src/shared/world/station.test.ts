import { describe, expect, it } from "vitest";
import { expectPlayable } from "./expect-playable";
import { doorFront, reachableFrom } from "./neighbourhood";
import { generateConcourse, generatePlatform, stationFixture } from "./station";

const lines = [
  { id: "blue", name: "Blue Line" },
  { id: "yellow", name: "Yellow Line" },
];

describe("metro station maps", () => {
  it("builds a playable concourse with a counter, TVMs, gates both ways and an escalator per line", () => {
    const c = generateConcourse("rajiv-chowk", lines);
    // Every fixture is reachable once the gates are open.
    const collide = [...c.collide];
    for (const g of c.doors.filter((d) => d.metro?.startsWith("gate"))) collide[g.tile.y * c.width + g.tile.x] = false;
    const open = { ...c, collide, doors: c.doors.filter((d) => !d.metro?.startsWith("gate")) };
    expectPlayable(open, "concourse");
    const kinds = c.doors.map((d) => d.metro ?? d.target);
    expect(kinds).toEqual(
      expect.arrayContaining(["counter", "tvm", "gate-in", "gate-out", "up:blue", "up:yellow", "exit"]),
    );
    expect(c.boards.map((b) => b.lineId)).toEqual(["blue", "yellow"]);
  });

  it("keeps the paid area apart from the free area except through the gates", () => {
    const c = generateConcourse("rajiv-chowk", lines);
    const free = reachableFrom(c, c.spawn);
    const at = (t: { x: number; y: number }) => t.y * c.width + t.x;
    expect(free.has(at(c.paidSpawn))).toBe(false);
    const gateIn = c.doors.find((d) => d.metro === "gate-in");
    const gateOut = c.doors.find((d) => d.metro === "gate-out");
    expect(gateIn && free.has(at(doorFront(gateIn)))).toBe(true);
    expect(gateOut && reachableFrom(c, c.paidSpawn).has(at(doorFront(gateOut)))).toBe(true);
  });

  it("builds a playable island platform with train doors on both tracks and a way down", () => {
    const p = generatePlatform("rajiv-chowk", "blue");
    expectPlayable(p, "platform");
    const reach = reachableFrom(p, p.spawn);
    for (const d of p.doors) expect(reach.has(doorFront(d).y * p.width + doorFront(d).x), d.metro).toBe(true);
    expect(p.doors.filter((d) => d.metro === "board:up").length).toBeGreaterThan(2);
    expect(p.doors.filter((d) => d.metro === "board:down").length).toBeGreaterThan(2);
    expect(p.doors.some((d) => d.metro === "down")).toBe(true);
  });

  it("is the same every time", () => {
    expect(generatePlatform("kashmere-gate", "red")).toEqual(generatePlatform("kashmere-gate", "red"));
  });

  it("builds Namo Bharat its own concourse: QR machines, its own gates, and a passage to the metro", () => {
    const c = generateConcourse("anand-vihar", [{ id: "namo-bharat", name: "Namo Bharat" }], {
      system: "rrts",
      interchange: true,
    });
    const kinds = c.doors.map((d) => d.metro ?? d.target);
    expect(kinds).toEqual(
      expect.arrayContaining(["rrts:counter", "rrts:tvm", "rrts:gate-in", "rrts:gate-out", "switch:dmrc", "exit"]),
    );
    expect(kinds).not.toContain("gate-in");
    const collide = [...c.collide];
    for (const g of c.doors.filter((d) => d.metro?.includes("gate"))) collide[g.tile.y * c.width + g.tile.x] = false;
    expectPlayable({ ...c, collide, doors: c.doors.filter((d) => !d.metro?.includes("gate")) }, "rrts concourse");
    const metro = generateConcourse("anand-vihar", lines, { interchange: true });
    expect(metro.doors.map((d) => d.metro)).toContain("switch:rrts");
  });
});

describe("stationFixture", () => {
  it("names an RRTS concourse's gates, counter and TVM like the metro's, so they get flaps and signs", () => {
    const rrts = generateConcourse("meerut-south", [{ id: "namo-bharat", name: "Namo Bharat" }], { system: "rrts" });
    const named = rrts.doors.map((d) => stationFixture(d.metro)).filter((f) => f !== null);
    expect(new Set(named)).toEqual(new Set(["counter", "tvm", "gate-in", "gate-out"]));
    expect(stationFixture("gate-in")).toBe("gate-in");
    expect(stationFixture("up:namo-bharat")).toBeNull();
    expect(stationFixture(undefined)).toBeNull();
  });
});
