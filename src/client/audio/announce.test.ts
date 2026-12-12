import { describe, expect, it } from "vitest";
import {
  arrivingAnnouncement,
  caption,
  changeFor,
  doorSide,
  nextStationAnnouncement,
  nextStop,
  spokenLine,
} from "./announce";

describe("metro announcements", () => {
  it("says the next station the DMRC way, in Hindi then English", () => {
    const a = nextStationAnnouncement({ name: "Rajiv Chowk", side: "left" });
    expect(a.hi).toBe("Agla station Rajiv Chowk hai. Darwaze baayi taraf khulenge.");
    expect(a.en).toBe("Next station is Rajiv Chowk. Doors will open on the left.");
  });

  it("opens the doors on the right when they do", () => {
    const a = nextStationAnnouncement({ name: "Kashmere Gate", side: "right" });
    expect(a.hi).toContain("daayi taraf khulenge");
    expect(a.en).toContain("open on the right");
  });

  it("names the lines to change for at an interchange", () => {
    const a = nextStationAnnouncement({ name: "Rajiv Chowk", side: "left", changeFor: ["Blue Line"] });
    expect(a.hi).toContain("Blue Line ke liye yahan badlein.");
    expect(a.en).toContain("Change here for Blue Line.");
    const two = nextStationAnnouncement({
      name: "Kashmere Gate",
      side: "left",
      changeFor: ["Red Line", "Violet Line"],
    });
    expect(two.en).toContain("Change here for Red Line and Violet Line.");
  });

  it("calls a train arriving at the platform", () => {
    const a = arrivingAnnouncement("Samaypur Badli");
    expect(a.hi).toContain("Samaypur Badli ki taraf jaane wali train");
    expect(a.en).toContain("The train towards Samaypur Badli is arriving");
  });

  it("puts both languages in one caption", () => {
    expect(caption({ hi: "A.", en: "B." })).toBe("A. · B.");
  });

  it("picks the same door side every time for a stop and direction", () => {
    const sides = new Set<string>();
    for (const id of ["rajiv-chowk", "kashmere-gate", "hauz-khas", "noida-sector-18", "dwarka-sector-21"])
      for (const h of ["up", "down"] as const) {
        expect(doorSide(id, h)).toBe(doorSide(id, h));
        sides.add(doorSide(id, h));
      }
    expect(sides).toEqual(new Set(["left", "right"]));
  });

  it("finds the next stop along the line, or none at the end", () => {
    const stations = ["a", "b", "c"];
    expect(nextStop(stations, "a", "up")).toBe("b");
    expect(nextStop(stations, "b", "down")).toBe("a");
    expect(nextStop(stations, "c", "up")).toBeNull();
    expect(nextStop(stations, "z", "up")).toBeNull();
  });

  it("names lines plainly and lists only the ones to change to", () => {
    expect(spokenLine("Blue Line (Vaishali branch)")).toBe("Blue Line");
    const here = [
      { id: "yellow", name: "Yellow Line" },
      { id: "blue", name: "Blue Line" },
      { id: "blue-branch", name: "Blue Line (Vaishali branch)" },
    ];
    expect(changeFor(here, ["yellow"])).toEqual(["Blue Line"]);
    expect(changeFor(here, ["blue"])).toEqual(["Yellow Line"]);
    expect(changeFor(here.slice(0, 1), ["yellow"])).toEqual([]);
  });
});
