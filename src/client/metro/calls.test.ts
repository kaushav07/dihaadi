import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { arrivingCall, nextStationCall, rideCall, sharedLines } from "./calls";
import { stationName } from "./journey";

const yellow = ncrMap.lines.find((l) => l.id === "yellow");
const interchange = ncrMap.stations.find(
  (s) => yellow?.stations.includes(s.id) && ncrMap.lines.filter((l) => l.stations.includes(s.id)).length > 1,
);

describe("metro calls on the real network", () => {
  it("announces a real station by name", () => {
    const id = yellow?.stations[1] as string;
    const a = nextStationCall(id, ["yellow"]);
    expect(a.hi).toContain(`Agla station ${stationName(id)} hai.`);
    expect(a.en).toContain(`Next station is ${stationName(id)}.`);
  });

  it("mentions the other lines at an interchange, not the one being ridden", () => {
    expect(interchange).toBeDefined();
    const a = nextStationCall(interchange?.id as string, ["yellow"]);
    expect(a.en).toContain("Change here for");
    expect(a.en).not.toContain("Yellow Line.");
  });

  it("calls the train by its terminus", () => {
    const end = yellow?.stations.at(-1) as string;
    expect(arrivingCall(end).en).toContain(stationName(end));
  });

  it("finds the line between two neighbouring stops", () => {
    const [a, b] = yellow?.stations ?? [];
    expect(sharedLines(a as string, b as string)).toContain("yellow");
  });
});

describe("calls during a ride", () => {
  const stops = (yellow?.stations ?? []).slice(0, 6);

  it("calls the last stop of the ride", () => {
    const a = rideCall(stops, stops.length - 2);
    expect(a?.en).toContain(`Next station is ${stationName(stops.at(-1) as string)}.`);
  });

  it("stays quiet between ordinary stops and off the end", () => {
    const ordinary = stops.findIndex(
      (_, k) =>
        k < stops.length - 2 && ncrMap.lines.filter((l) => l.stations.includes(stops[k + 1] as string)).length === 1,
    );
    expect(ordinary).toBeGreaterThanOrEqual(0);
    expect(rideCall(stops, ordinary)).toBeNull();
    expect(rideCall(stops, stops.length - 1)).toBeNull();
  });

  it("calls an interchange on the way", () => {
    const line = yellow?.stations ?? [];
    const k = line.findIndex((id, i) => i > 0 && id === interchange?.id) - 1;
    expect(rideCall([...line.slice(0, k + 2), "x", "y"], k)?.en).toContain("Change here for");
  });
});
