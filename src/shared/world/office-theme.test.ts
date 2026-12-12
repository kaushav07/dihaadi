import { describe, expect, it } from "vitest";
import { companies } from "../companies";
import { ncrMap } from "../map";
import { OFFICE_THEMES, officeTheme } from "./office-theme";

describe("officeTheme", () => {
  it("gives each named hub its building", () => {
    expect(officeTheme({ hubId: "cyber-city", cityId: "gurugram" })).toBe("glass");
    expect(officeTheme({ hubId: "noida-sector-62", cityId: "noida" })).toBe("itpark");
    expect(officeTheme({ hubId: "connaught-place", cityId: "delhi" })).toBe("heritage");
    expect(officeTheme({ hubId: "okhla-industrial-area", cityId: "delhi" })).toBe("startup");
  });

  it("falls back on the hub's city, then on a glass tower", () => {
    expect(officeTheme({ hubId: "sohna-road", cityId: "gurugram" })).toBe("glass");
    expect(officeTheme({ hubId: "knowledge-park", cityId: "greater-noida" })).toBe("itpark");
    expect(officeTheme({})).toBe("glass");
  });

  it("lets a startup Company bring its bean bags anywhere", () => {
    expect(officeTheme({ hubId: "cyber-city", cityId: "gurugram", companyId: "zomatoe" })).toBe("startup");
  });

  it("is the same every time and uses every theme across the NCR's hubs", () => {
    const seen = new Set(ncrMap.hubs.map((h) => officeTheme({ hubId: h.id, cityId: h.cityId })));
    expect([...seen].sort()).toEqual([...OFFICE_THEMES].sort());
    for (const h of ncrMap.hubs)
      expect(officeTheme({ hubId: h.id, cityId: h.cityId })).toBe(officeTheme({ hubId: h.id, cityId: h.cityId }));
  });

  it("puts each Company in the building its hub is known for", () => {
    const of = (id: string) => {
      const c = companies.find((x) => x.id === id);
      return officeTheme({ hubId: c?.officeHubId, companyId: id });
    };
    expect(of("delight")).toBe("heritage");
    expect(of("infosus")).toBe("itpark");
    expect(of("toggle")).toBe("glass");
    expect(of("zomatoe")).toBe("startup");
  });
});
