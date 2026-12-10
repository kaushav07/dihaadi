import { describe, expect, it } from "vitest";

const companies = import.meta.glob<{ id: string; officeHubId: string }>("../../../data/companies/*.json", {
  eager: true,
  import: "default",
});
const hubFiles = import.meta.glob<{ id: string }[]>("../../../data/map/hubs/*.json", {
  eager: true,
  import: "default",
});

describe("data across folders", () => {
  const hubIds = new Set(Object.values(hubFiles).flatMap((hubs) => hubs.map((h) => h.id)));

  it.each(Object.values(companies).map((c) => [c.id, c.officeHubId]))(
    "%s office hub %s exists on the map",
    (_, hub) => {
      expect(hubIds.has(hub)).toBe(true);
    },
  );
});
