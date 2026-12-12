import { describe, expect, it } from "vitest";
import { defaultSystem, gateSystem, isRrtsStation, qrFare, rrtsFare, rrtsStationHere, systemsAt } from "./rrts";

describe("RRTS gates", () => {
  it("sends Namo Bharat through its own gates and every other line through the metro's", () => {
    expect(gateSystem("namo-bharat")).toBe("rrts");
    expect(gateSystem("blue")).toBe("dmrc");
  });

  it("knows which stations have which gates", () => {
    expect(systemsAt("anand-vihar")).toEqual(["dmrc", "rrts"]);
    expect(systemsAt("meerut-south")).toEqual(["rrts"]);
    expect(systemsAt("rajiv-chowk")).toEqual(["dmrc"]);
    expect(defaultSystem("meerut-south")).toBe("rrts");
    expect(defaultSystem("anand-vihar")).toBe("dmrc");
    expect(isRrtsStation("rajiv-chowk")).toBe(false);
  });

  it("prices QR tickets by NCRTC's chart, premium dearer", () => {
    expect(qrFare("sarai-kale-khan-nizamuddin", "duhai-depot", false)).toBe(110);
    expect(qrFare("sarai-kale-khan-nizamuddin", "duhai-depot", true)).toBe(130);
    expect(rrtsFare("anand-vihar", "sahibabad")).toBe(20);
    expect(qrFare("rajiv-chowk", "anand-vihar", false)).toBeNull();
  });
});

describe("rrtsStationHere", () => {
  it("starts the phone's QR ticket at the Namo Bharat station the Player stands at", () => {
    expect(rrtsStationHere({ place: { kind: "station", id: "meerut-south" }, trip: null })).toBe("meerut-south");
    expect(rrtsStationHere({ place: { kind: "station", id: "meerut-south" }, trip: {} })).toBeNull();
    expect(rrtsStationHere({ place: { kind: "station", id: "rajiv-chowk" }, trip: null })).toBeNull();
    expect(rrtsStationHere({ place: { kind: "home" }, trip: null })).toBeNull();
    expect(rrtsStationHere(null)).toBeNull();
  });
});
