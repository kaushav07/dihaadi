import { describe, expect, it } from "vitest";
import {
  atDelhi,
  HOME_TEAM,
  iplSeason,
  liveMatch,
  matchById,
  matchDayScene,
  matchOn,
  STANDS,
  stadiumLift,
  TEAMS,
  table,
  upcoming,
  watchLift,
} from "./ipl";

describe("the Indian Pitch League", () => {
  const season = iplSeason(2027);

  it("plays 45 league games and four playoffs, from late March into May", () => {
    expect(season).toHaveLength(49);
    expect(season.filter((m) => m.stage === "league")).toHaveLength(45);
    expect(season[0]?.month).toBe(3);
    expect(season[0]?.day).toBeGreaterThanOrEqual(22);
    expect(season[0]?.day).toBeLessThanOrEqual(24);
    const last = season.at(-1);
    expect(last?.stage).toBe("final");
    expect(last?.month).toBe(5);
  });

  it("has every team play every other exactly once in the league", () => {
    const pairs = new Set(season.filter((m) => m.stage === "league").map((m) => [m.home, m.away].sort().join("-")));
    expect(pairs.size).toBe(45);
    for (const t of TEAMS) {
      expect(season.filter((m) => m.stage === "league" && (m.home === t.id || m.away === t.id))).toHaveLength(9);
    }
  });

  it("is the same season every time, and a different one next year", () => {
    expect(iplSeason(2027).map((m) => m.result.winner)).toEqual(season.map((m) => m.result.winner));
    expect(
      iplSeason(2028)
        .map((m) => m.home)
        .join(),
    ).not.toBe(season.map((m) => m.home).join());
  });

  it("sends the table's top two to qualifier 1 and the final has the right teams", () => {
    const rows = table(2027, season);
    expect(rows.reduce((n, r) => n + r.points, 0)).toBe(90);
    const q1 = season.find((m) => m.stage === "qualifier-1");
    expect([q1?.home, q1?.away]).toEqual([rows[0]?.team, rows[1]?.team]);
    const final = season.find((m) => m.stage === "final");
    expect(final?.home).toBe(q1?.result.winner);
  });

  it("finds the match on a day and live only in the evening", () => {
    const m = season[3];
    if (!m) throw new Error("no match");
    expect(matchOn(m)?.id).toBe(m.id);
    expect(liveMatch({ ...m, hour: 20 })?.id).toBe(m.id);
    expect(liveMatch({ ...m, hour: 14 })).toBeNull();
    expect(matchOn({ year: 2027, month: 8, day: 1 })).toBeNull();
    expect(matchById(m.id)?.no).toBe(m.no);
  });

  it("lists upcoming games, rolling into next season after the final", () => {
    expect(upcoming({ year: 2027, month: 1, day: 1 }, 3).map((m) => m.no)).toEqual([1, 2, 3]);
    expect(upcoming({ year: 2027, month: 7, day: 1 }, 1)[0]?.year).toBe(2028);
  });

  it("gives Delhi home games at real ticket prices", () => {
    expect(season.filter(atDelhi).length).toBeGreaterThanOrEqual(3);
    expect(STANDS.map((s) => s.price)).toEqual([1_000, 1_750, 2_500, 5_000]);
  });

  it("lifts the mood more at the ground than on TV", () => {
    const home = season.find(atDelhi);
    if (!home) throw new Error("no home game");
    expect(stadiumLift(home)).toBeGreaterThan(watchLift(home));
    expect(matchDayScene(home).join(" ")).toContain("Dhurandhars");
    expect(home.home).toBe(HOME_TEAM);
  });
});
