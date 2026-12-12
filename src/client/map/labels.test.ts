import { describe, expect, it } from "vitest";
import { ncrMap } from "../../shared/map";
import { homeMarkPx } from "./camera";
import { bucketScale, labelBox, labelBucket, placeLabels } from "./labels";

const station = (id: string) => {
  const s = ncrMap.stations.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return { id: s.id, x: s.x, y: s.y, text: s.name, priority: 1 };
};
const all = ncrMap.stations.map((s) => ({ id: s.id, x: s.x, y: s.y, text: s.name, priority: 1 }));

function boxesOf(shown: Map<string, { dx: number; dy: number; anchor: "start" | "middle" | "end" }>, s: number) {
  return [...shown].map(([id, spot]) => labelBox(all.find((i) => i.id === id) ?? station(id), spot, s));
}

describe("map labels", () => {
  it("never lets two shown labels overlap, at any zoom", () => {
    for (const s of [1.3, 2, 3, 5, 8]) {
      const boxes = boxesOf(placeLabels(all, s), s);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i] as (typeof boxes)[number];
          const b = boxes[j] as (typeof boxes)[number];
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, `s=${s} ${i} ${j}`).toBe(false);
        }
    }
  });

  it("shows more names as the map zooms in", () => {
    const counts = [1.3, 2.6, 5, 9].map((s) => placeLabels(all, s).size);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1] as number);
    expect(counts.at(-1)).toBeGreaterThan(all.length * 0.8);
  });

  it("separates Karkarduma and Anand Vihar, and Punjabi Bagh West and Inderlok", () => {
    for (const pair of [
      ["karkarduma", "anand-vihar"],
      ["punjabi-bagh-west", "inderlok"],
    ]) {
      const items = pair.map(station);
      const shown = placeLabels(items, 3);
      if (shown.size < 2) continue;
      const [a, b] = items.map((i) => labelBox(i, shown.get(i.id) as never, 3));
      expect(a && b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
    }
  });

  it("puts the more important label first", () => {
    const a = { ...station("karkarduma"), priority: 1 };
    const b = { ...station("anand-vihar"), priority: 9 };
    expect(placeLabels([a, b], 1).has("anand-vihar")).toBe(true);
  });

  it("buckets zoom levels", () => {
    expect(labelBucket(bucketScale(7))).toBe(7);
    expect(labelBucket(2.0)).toBe(labelBucket(2.03));
  });

  it("keeps names out from under the Home pin", () => {
    const s = 5;
    const laxmi = station("laxmi-nagar");
    const free = placeLabels([laxmi], s).get("laxmi-nagar");
    expect(free).toBeDefined();
    // The Home pin of a Player living right by the station.
    const mark = { x: laxmi.x + 2, y: laxmi.y, ...homeMarkPx(s) };
    const spot = placeLabels([laxmi], s, [], [mark]).get("laxmi-nagar");
    if (spot) {
      const b = labelBox(laxmi, spot, s);
      const k = {
        x0: mark.x - mark.left / s,
        x1: mark.x + mark.right / s,
        y0: mark.y - mark.top / s,
        y1: mark.y + mark.bottom / s,
      };
      expect(b.x0 < k.x1 && k.x0 < b.x1 && b.y0 < k.y1 && k.y0 < b.y1).toBe(false);
    }
    expect(spot).not.toEqual(free);
  });
});
