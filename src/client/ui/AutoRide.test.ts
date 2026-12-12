import { describe, expect, it } from "vitest";
import { spokenPlace } from "./AutoRide";

describe("spokenPlace", () => {
  it("drops 'metro station' from a station's name", () => {
    expect(spokenPlace({ kind: "station", id: "kalkaji-mandir" }, "laxmi-nagar")).toBe("Kalkaji Mandir");
  });

  it("drops 'Namo Bharat station' from a Namo Bharat-only stop's name", () => {
    expect(spokenPlace({ kind: "station", id: "meerut-south" }, "laxmi-nagar")).toBe("Meerut South");
  });

  it("tells a station apart from the hub of the same name", () => {
    const station = spokenPlace({ kind: "station", id: "nehru-place" }, "laxmi-nagar");
    const hub = spokenPlace({ kind: "hub", id: "nehru-place" }, "laxmi-nagar");
    expect(hub).toBe("Nehru Place");
    expect(station).toBe("Nehru Place metro");
  });
});
