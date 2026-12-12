import { describe, expect, it } from "vitest";
import {
  canAct,
  cityOfPlace,
  FRIENDS,
  friendById,
  friendIsHere,
  friendLine,
  friendsHere,
  LEVEL_POINTS,
  levelOf,
  toNextLevel,
  weekKeyOf,
} from "./friends";

const ctx = (place: string, hour: number, weekday = 3) => ({ place, homeAreaId: "noida-sector-62", hour, weekday });
const bunty = friendById("bunty");
const ritika = friendById("ritika");
const sameer = friendById("sameer");
const ramesh = friendById("ramesh");
if (!bunty || !ritika || !sameer || !ramesh) throw new Error("friends missing");

describe("friends", () => {
  it("has the four recurring friends, each with a line for every action they do", () => {
    expect(FRIENDS.map((f) => f.id)).toEqual(["bunty", "ritika", "sameer", "ramesh"]);
    for (const f of FRIENDS)
      for (const a of f.actions)
        for (const level of [0, 2, 5]) expect(friendLine(f, a, level).length, `${f.id} ${a}`).toBeGreaterThan(5);
  });

  it("levels up by points", () => {
    expect(levelOf(0)).toBe(0);
    expect(levelOf(4)).toBe(0);
    expect(levelOf(5)).toBe(1);
    expect(levelOf(LEVEL_POINTS[5])).toBe(5);
    expect(toNextLevel(0)).toBe(5);
    expect(toNextLevel(1000)).toBeNull();
  });

  it("puts the flatmate and the chai-wala at home, the office buddy at an office on a weekday", () => {
    expect(friendIsHere(bunty, ctx("home", 22))).toBe(true);
    expect(friendIsHere(bunty, ctx("area:noida-sector-62", 7))).toBe(true);
    expect(friendIsHere(bunty, ctx("home", 13))).toBe(false);
    expect(friendIsHere(ramesh, ctx("area:noida-sector-62", 9))).toBe(true);
    expect(friendIsHere(ritika, ctx("hub:cyber-city", 16))).toBe(true);
    expect(friendIsHere(ritika, ctx("hub:cyber-city", 16, 6))).toBe(false);
    expect(friendIsHere(ritika, ctx("station:rajiv-chowk", 16))).toBe(false);
  });

  it("finds the college friend anywhere in Noida in the evening", () => {
    expect(cityOfPlace("hub:noida-sector-18")).toBe("noida");
    expect(cityOfPlace("station:noida-sector-18")).toBe("noida");
    expect(cityOfPlace("hub:cyber-city")).toBe("gurugram");
    expect(friendIsHere(sameer, ctx("station:noida-sector-18", 19))).toBe(true);
    expect(friendIsHere(sameer, ctx("station:rajiv-chowk", 19))).toBe(false);
    expect(friendsHere(ctx("home", 20)).map((f) => f.id)).toEqual(["bunty", "sameer", "ramesh"]);
  });

  it("finds a friend at their weekend outing's place, in its window", () => {
    // Saturday evening, Ritika is by the lake at Hauz Khas; on a Wednesday she is not.
    expect(friendIsHere(ritika, ctx("station:hauz-khas", 18, 6))).toBe(true);
    expect(friendIsHere(ritika, ctx("station:hauz-khas", 18))).toBe(false);
    // Sunday morning, Bunty is up early for Paranthe Wali Gali.
    expect(friendIsHere(bunty, ctx("station:chandni-chowk", 9, 0))).toBe(true);
    expect(friendsHere(ctx("station:majnu-ka-tilla", 15, 6))).toEqual([]);
    expect(friendsHere(ctx("station:vidhan-sabha", 15, 6)).map((f) => f.id)).toEqual(["bunty"]);
  });

  it("allows each action once a day, and help once a week", () => {
    const today = { dayKey: "2027-4-8", weekKey: weekKeyOf({ year: 2027, month: 4, day: 8 }) };
    const none = { daily: {}, helpedWeek: null };
    expect(canAct(ritika, "chai", ctx("hub:ito", 12), none, today)).toBeNull();
    expect(canAct(ritika, "eat", ctx("hub:ito", 12), none, today)).toBe("cannot");
    expect(canAct(ritika, "chai", ctx("home", 12), none, today)).toBe("not_here");
    expect(canAct(ritika, "chai", ctx("hub:ito", 12), { daily: { chai: "2027-4-8" }, helpedWeek: null }, today)).toBe(
      "already_today",
    );
    expect(canAct(ritika, "help", ctx("hub:ito", 12), { daily: {}, helpedWeek: today.weekKey }, today)).toBe(
      "already_this_week",
    );
  });

  it("keys a week by its Monday", () => {
    // 2027-04-08 is a Thursday; that week's Monday is the 5th. Sunday the 11th is the same week.
    expect(weekKeyOf({ year: 2027, month: 4, day: 8 })).toBe("2027-4-5");
    expect(weekKeyOf({ year: 2027, month: 4, day: 11 })).toBe("2027-4-5");
    expect(weekKeyOf({ year: 2027, month: 4, day: 12 })).toBe("2027-4-12");
  });
});
