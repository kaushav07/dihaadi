import { describe, expect, it } from "vitest";
import { realToGame, startOfGameDay } from "./clock";
import { ncrMap } from "./map";
import { metroNetwork } from "./metro";
import {
  ACCESS_MINUTES,
  arrivalTime,
  HOME,
  hasArrived,
  placeFromKey,
  placeKey,
  planTrip,
  presenceLocationId,
} from "./travel";

const net = metroNetwork(ncrMap);

describe("place keys", () => {
  it("round-trips every kind of place", () => {
    for (const place of [HOME, { kind: "station", id: "rajiv-chowk" }, { kind: "hub", id: "cyber-city" }] as const) {
      expect(placeFromKey(placeKey(place))).toEqual(place);
    }
    expect(placeFromKey("moon:base")).toBeNull();
    expect(placeFromKey("station:Not Kebab")).toBeNull();
  });

  it("gives offices and stations separate presence rooms and Home none", () => {
    expect(presenceLocationId(HOME)).toBeNull();
    expect(presenceLocationId({ kind: "hub", id: "ito" })).toBe("hub-ito");
    expect(presenceLocationId({ kind: "station", id: "ito" })).toBe("station-ito");
  });
});

describe("planTrip", () => {
  it("goes from Home in Laxmi Nagar to Cyber City by metro", () => {
    const plan = planTrip(ncrMap, net, "laxmi-nagar", HOME, { kind: "hub", id: "cyber-city" });
    if (typeof plan === "string") throw new Error(plan);
    expect(["laxmi-nagar", "nirman-vihar"]).toContain(plan.route.fromStationId);
    expect(plan.route.interchanges).toBeGreaterThanOrEqual(1);
    expect(plan.fare).toBeGreaterThan(0);
    expect(plan.minutes).toBe(plan.route.minutes + 2 * ACCESS_MINUTES);
  });

  it("needs no walk to or from a station", () => {
    const plan = planTrip(
      ncrMap,
      net,
      "laxmi-nagar",
      { kind: "station", id: "rajiv-chowk" },
      {
        kind: "station",
        id: "new-delhi",
      },
    );
    if (typeof plan === "string") throw new Error(plan);
    expect(plan.minutes).toBe(plan.route.minutes);
  });

  it("refuses unknown places and staying put", () => {
    expect(planTrip(ncrMap, net, "laxmi-nagar", HOME, { kind: "hub", id: "atlantis" })).toBe("unknown_place");
    expect(planTrip(ncrMap, net, "laxmi-nagar", HOME, HOME)).toBe("same_place");
  });
});

describe("trip timing", () => {
  it("arrives the right number of World Clock minutes later", () => {
    const departs = startOfGameDay(2027, 3, 4);
    const arrives = arrivalTime(departs, 75);
    expect(realToGame(arrives)).toMatchObject({ day: 4, hour: 1, minute: 15 });
    expect(hasArrived({ arrivesAt: arrives }, arrives - 1)).toBe(false);
    expect(hasArrived({ arrivesAt: arrives }, arrives)).toBe(true);
  });
});
