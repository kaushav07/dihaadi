import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { HOME, type Place } from "../../shared/travel";
import { placePoint } from "../game/places";
import { along, routeShape, WALK_COLOUR } from "./route";

const network = metroNetwork(ncrMap);
const colour = (id: string) => ncrMap.lines.find((l) => l.id === id)?.colour;
const pointOf = (home: string) => (p: Place) => placePoint(p, home);

describe("routeShape", () => {
  it("rides one line between two of its stations", () => {
    const shape = routeShape(
      ncrMap,
      network,
      "laxmi-nagar",
      { kind: "station", id: "rajiv-chowk" },
      { kind: "station", id: "kashmere-gate" },
      pointOf("laxmi-nagar"),
    );
    expect(shape).not.toBeNull();
    if (!shape) return;
    expect(shape.stopIds[0]).toBe("rajiv-chowk");
    expect(shape.stopIds.at(-1)).toBe("kashmere-gate");
    expect(shape.colours).toHaveLength(shape.points.length - 1);
    expect(shape.colours.every((c) => c === colour("yellow"))).toBe(true);
    expect(shape.stops).toHaveLength(shape.points.length);
  });

  it("walks from Home and changes colour at an interchange", () => {
    const shape = routeShape(
      ncrMap,
      network,
      "laxmi-nagar",
      HOME,
      { kind: "hub", id: "cyber-city" },
      pointOf("laxmi-nagar"),
    );
    expect(shape).not.toBeNull();
    if (!shape) return;
    expect(shape.colours[0]).toBe(WALK_COLOUR);
    expect(shape.colours.at(-1)).toBe(WALK_COLOUR);
    expect(new Set(shape.colours.filter((c) => c !== WALK_COLOUR)).size).toBeGreaterThan(1);
    // Never the same point twice in a row.
    for (let i = 1; i < shape.points.length; i++) expect(shape.points[i]).not.toEqual(shape.points[i - 1]);
  });

  it("draws the walk from Home to its own station, which rides nothing", () => {
    // Without a shape the map never plays the walk nor arrives, and the Player is stuck on it.
    const to = { kind: "station", id: "laxmi-nagar" } as const;
    const shape = routeShape(ncrMap, network, "laxmi-nagar", HOME, to, pointOf("laxmi-nagar"));
    expect(shape).not.toBeNull();
    const st = placePoint(to, "laxmi-nagar");
    expect(shape?.points.at(-1)).toEqual({ x: st?.x, y: st?.y });
    expect(shape?.colours.every((c) => c === WALK_COLOUR)).toBe(true);
  });

  it("has nothing for the same place", () => {
    const here = { kind: "station", id: "rajiv-chowk" } as const;
    expect(routeShape(ncrMap, network, "laxmi-nagar", here, here, pointOf("laxmi-nagar"))).toBeNull();
  });
});

describe("along", () => {
  const shape = {
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ],
  };
  it("walks by length and reports the segment and heading", () => {
    expect(along(shape, 0.25)).toEqual({ p: { x: 5, y: 0 }, segment: 0, angle: 0 });
    const late = along(shape, 0.75);
    expect(late.p).toEqual({ x: 10, y: 5 });
    expect(late.segment).toBe(1);
    expect(late.angle).toBe(90);
    expect(along(shape, 2).p).toEqual({ x: 10, y: 10 });
  });
});
