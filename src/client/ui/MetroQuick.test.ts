import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { clockText, nextTrains, originDepartures } from "../../shared/metro-rules";
import { closedNote } from "./MetroQuick";

const blue = ncrMap.lines.find((l) => l.id === "blue");
if (!blue) throw new Error("no blue line");
const MONDAY = 1;
const first = originDepartures("blue", MONDAY)[0] as number;
const origin = blue.stations[0] as string;

describe("closedNote", () => {
  it("waits a minute for the first train instead of refusing", () => {
    const now = { minuteOfDay: first - 1, weekday: MONDAY };
    expect(closedNote(blue, origin, "up", now)).toBeNull();
    // Down the line the first train calls later: more than inService's half hour, but still worth waiting for.
    const later = blue.stations.find((id) => {
      const call = nextTrains(blue, id, "up", now, 1, 0, 24 * 60)[0];
      return call !== undefined && call.inMinutes > 30 && call.inMinutes <= 60;
    });
    expect(later).toBeDefined();
    expect(closedNote(blue, later as string, "up", now)).toBeNull();
  });
  it("runs while the line is in service", () => {
    expect(closedNote(blue, origin, "up", { minuteOfDay: 12 * 60, weekday: MONDAY })).toBeNull();
  });
  it("refuses in the dead of night with the first train's time at this station", () => {
    const station = blue.stations[30] as string;
    const now = { minuteOfDay: 3 * 60, weekday: MONDAY };
    const here = nextTrains(blue, station, "up", now, 1, 0, 24 * 60)[0];
    expect(here).toBeDefined();
    expect(closedNote(blue, station, "up", now)).toBe(
      `${blue.name} band hai. Pehli train ${clockText(here?.at ?? 0)}.`,
    );
  });
});
