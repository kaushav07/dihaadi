import { describe, expect, it } from "vitest";
import { ncrMap } from "./map";
import { tokenStationIds } from "./metro-trip";

describe("tokenStationIds", () => {
  it("sells tokens only to stations on the operators' own lines", () => {
    const dmrc = tokenStationIds(ncrMap, "laxmi-nagar");
    expect(dmrc.has("vaishali")).toBe(true);
    expect(dmrc.has("alpha-1")).toBe(false);
    expect(dmrc.has("cyber-city")).toBe(false);
    expect(dmrc.has("laxmi-nagar")).toBe(false);
  });

  it("sells both networks' tokens where two operators share a station", () => {
    const skk = tokenStationIds(ncrMap, "sarai-kale-khan-nizamuddin");
    expect(skk.has("ghaziabad-rrts")).toBe(true);
    expect(skk.has("maujpur-babarpur")).toBe(true);
  });
});
