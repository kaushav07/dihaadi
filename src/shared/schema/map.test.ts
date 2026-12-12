import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ncrMap } from "../map";
import {
  AreaSchema,
  CitySchema,
  HubSchema,
  MetroLineSchema,
  StationSchema,
  StreetWalkSchema,
  WalkingLinkSchema,
} from "./map";

const files = import.meta.glob<unknown>("../../../data/map/**/*.json", { eager: true, import: "default" });

function schemaFor(path: string): z.ZodType {
  if (path.endsWith("/cities.json")) return z.array(CitySchema);
  if (path.endsWith("/stations.json")) return z.array(StationSchema);
  if (path.endsWith("/walking-links.json")) return z.array(WalkingLinkSchema);
  if (path.endsWith("/street-walks.json")) return z.array(StreetWalkSchema);
  if (path.includes("/lines/")) return MetroLineSchema;
  if (path.includes("/areas/")) return z.array(AreaSchema);
  if (path.includes("/hubs/")) return z.array(HubSchema);
  throw new Error(`No schema for ${path}; add one in map.test.ts`);
}

function fileId(path: string): string {
  return (
    path
      .split("/")
      .pop()
      ?.replace(/\.json$/, "") ?? ""
  );
}

function duplicates(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

const { cities, stations, lines, walkingLinks, areas, hubs } = ncrMap;
const stationIds = new Set(stations.map((s) => s.id));
const cityIds = new Set(cities.map((c) => c.id));

/** Station id -> ids of the lines that stop there. */
const linesAt = new Map<string, Set<string>>();
for (const line of lines) {
  for (const id of line.stations) {
    const set = linesAt.get(id) ?? new Set();
    set.add(line.id);
    linesAt.set(id, set);
  }
}

describe("data/map files", () => {
  it.each(Object.keys(files))("%s matches its schema", (path) => {
    const result = schemaFor(path).safeParse(files[path]);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("names each line file after its line id", () => {
    for (const [path, data] of Object.entries(files)) {
      if (path.includes("/lines/")) expect((data as { id: string }).id).toBe(fileId(path));
    }
  });

  it("names each area and hub file after the city its entries are in", () => {
    for (const [path, data] of Object.entries(files)) {
      if (!path.includes("/areas/") && !path.includes("/hubs/")) continue;
      for (const entry of data as { cityId: string }[]) expect(entry.cityId).toBe(fileId(path));
    }
  });
});

describe("NCR Map", () => {
  it("has the NCR cities, Meerut included", () => {
    expect(cities.map((c) => c.id).sort()).toEqual(
      ["delhi", "faridabad", "ghaziabad", "greater-noida", "gurugram", "meerut", "noida"].sort(),
    );
  });

  it("has unique ids within each kind", () => {
    for (const kind of [cities, stations, lines, areas, hubs]) {
      expect(duplicates(kind.map((x) => x.id))).toEqual([]);
    }
  });

  it("has unique station names, so no interchange is split into two stations", () => {
    expect(duplicates(stations.map((s) => s.name))).toEqual([]);
  });

  it("only references stations that exist", () => {
    const referenced = [
      ...lines.flatMap((l) => l.stations),
      ...walkingLinks.flatMap((w) => [w.from, w.to]),
      ...areas.flatMap((a) => a.nearestStationIds),
      ...hubs.flatMap((h) => h.nearestStationIds),
    ];
    expect(referenced.filter((id) => !stationIds.has(id))).toEqual([]);
  });

  it("puts every station on at least one line", () => {
    expect(stations.filter((s) => !linesAt.has(s.id)).map((s) => s.id)).toEqual([]);
  });

  it("lists each station once per line, except a last station that closes a loop", () => {
    for (const line of lines) {
      const body = line.stations.slice(0, -1);
      expect(duplicates(body), line.id).toEqual([]);
      expect(line.stations.at(-1), line.id).not.toBe(line.stations.at(-2));
      expect(new Set(line.stations).size, line.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("points each branch at a line that exists", () => {
    const lineIds = new Set(lines.map((l) => l.id));
    for (const line of lines) if (line.branchOf) expect(lineIds.has(line.branchOf), line.id).toBe(true);
  });

  it.each([
    ["rajiv-chowk", ["blue", "yellow"]],
    ["kashmere-gate", ["red", "violet", "yellow"]],
    ["central-secretariat", ["violet", "yellow"]],
    ["mandi-house", ["blue", "violet"]],
    ["new-delhi", ["airport-express", "yellow"]],
    ["hauz-khas", ["magenta", "yellow"]],
    ["dilli-haat-ina", ["pink", "yellow"]],
    ["lajpat-nagar", ["pink", "violet"]],
    ["kalkaji-mandir", ["magenta", "violet"]],
    ["botanical-garden", ["blue", "magenta"]],
    ["janakpuri-west", ["blue", "magenta"]],
    ["yamuna-bank", ["blue", "blue-branch"]],
    ["mayur-vihar-i", ["blue", "pink"]],
    ["anand-vihar", ["blue-branch", "namo-bharat", "pink"]],
    ["sarai-kale-khan-nizamuddin", ["namo-bharat", "pink"]],
    ["karkarduma", ["blue-branch", "pink"]],
    ["rajouri-garden", ["blue", "pink"]],
    ["kirti-nagar", ["blue", "green-branch"]],
    ["inderlok", ["green", "red"]],
    ["ashok-park-main", ["green", "green-branch"]],
    ["punjabi-bagh-west", ["green", "pink"]],
    ["netaji-subhash-place", ["pink", "red"]],
    ["welcome", ["pink", "red"]],
    ["azadpur", ["pink", "yellow"]],
    ["majlis-park", ["magenta-north", "pink"]],
    ["haiderpur-badli-mor", ["magenta-north", "yellow"]],
    ["madhuban-chowk", ["magenta-north", "red"]],
    ["dwarka-sector-21", ["airport-express", "blue"]],
    ["dwarka-kakrola", ["blue", "grey"]],
    ["sikanderpur", ["rapid-metro", "yellow"]],
  ])("makes %s an interchange of %j", (station, expected) => {
    expect([...(linesAt.get(station) ?? [])].sort()).toEqual(expected);
  });

  it("only adds walking links between stations with no shared line", () => {
    for (const { from, to } of walkingLinks) {
      const shared = [...(linesAt.get(from) ?? [])].filter((l) => linesAt.get(to)?.has(l));
      expect(shared, `${from} - ${to}`).toEqual([]);
    }
  });

  it("can reach every station from Rajiv Chowk by metro and walking links", () => {
    const next = new Map<string, string[]>();
    const join = (a: string, b: string) => {
      next.set(a, [...(next.get(a) ?? []), b]);
      next.set(b, [...(next.get(b) ?? []), a]);
    };
    for (const line of lines) {
      line.stations.forEach((id, i) => {
        const prev = line.stations[i - 1];
        if (prev) join(prev, id);
      });
    }
    for (const { from, to } of walkingLinks) join(from, to);

    const seen = new Set(["rajiv-chowk"]);
    const queue = ["rajiv-chowk"];
    for (let id = queue.shift(); id; id = queue.shift()) {
      for (const n of next.get(id) ?? []) {
        if (!seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    expect([...stationIds].filter((id) => !seen.has(id))).toEqual([]);
  });

  it("puts every area and hub in a city that exists", () => {
    for (const place of [...areas, ...hubs]) expect(cityIds.has(place.cityId), place.id).toBe(true);
  });

  it("gives every city at least one Home area and one work hub", () => {
    for (const id of cityIds) {
      expect(
        areas.some((a) => a.cityId === id),
        id,
      ).toBe(true);
      expect(
        hubs.some((h) => h.cityId === id),
        id,
      ).toBe(true);
    }
  });
});
