import { describe, expect, it } from "vitest";
import { placeName, STATION_SUFFIX } from "./places";

describe("placeName", () => {
  it("calls a Namo Bharat-only stop a Namo Bharat station, and a metro or interchange stop a metro station", () => {
    expect(placeName({ kind: "station", id: "meerut-south" }, null)).toBe("Meerut South Namo Bharat station");
    expect(placeName({ kind: "station", id: "rajiv-chowk" }, null)).toBe("Rajiv Chowk metro station");
    expect(placeName({ kind: "station", id: "anand-vihar" }, null)).toBe("Anand Vihar metro station");
  });

  it("lets callers drop either ending for a short name", () => {
    expect(placeName({ kind: "station", id: "meerut-south" }, null).replace(STATION_SUFFIX, "")).toBe("Meerut South");
    expect(placeName({ kind: "station", id: "rajiv-chowk" }, null).replace(STATION_SUFFIX, "")).toBe("Rajiv Chowk");
  });
});
