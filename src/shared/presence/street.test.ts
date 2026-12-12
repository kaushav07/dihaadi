import { describe, expect, it } from "vitest";
import { locationIdSchema, MAX_PATH_POINTS } from "./protocol";
import { PathBatcher, STREET_SEND_INTERVAL_MS, streetLocationId } from "./street";

describe("streetLocationId", () => {
  it("names a street by its place, and a market or landmark inside by its Zone too", () => {
    expect(streetLocationId({ kind: "station", id: "hauz-khas" }, null)).toBe("street-station-hauz-khas");
    expect(streetLocationId({ kind: "station", id: "hauz-khas" }, "hauz-khas-village-market")).toBe(
      "street-station-hauz-khas-hauz-khas-village-market",
    );
    expect(streetLocationId({ kind: "hub", id: "ito" }, null)).not.toBe("hub-ito");
  });

  it("always gives an id the Worker accepts", () => {
    const id = streetLocationId({ kind: "area", id: "a".repeat(80) }, "some-very-long-zone-name");
    expect(locationIdSchema.safeParse(id).success).toBe(true);
  });
});

describe("PathBatcher", () => {
  const T = STREET_SEND_INTERVAL_MS;

  it("sends nothing while the Player stands still", () => {
    const b = new PathBatcher();
    expect(b.record({ x: 8, y: 8 }, "down", 0)).toEqual({ points: [{ x: 8, y: 8 }], facing: "down" });
    for (let t = 100; t < 10 * T; t += 100) expect(b.record({ x: 8, y: 8 }, "down", t)).toBeNull();
  });

  it("batches a walk into one path at most every interval, keeping only the turns", () => {
    const b = new PathBatcher();
    b.record({ x: 8, y: 8 }, "down", 0);
    // Walk right along a road, then down: frame by frame.
    const sent = [
      ...Array.from({ length: 32 }, (_, i) => b.record({ x: 9 + i, y: 8 }, "right", 16 * (i + 1))),
      ...Array.from({ length: 16 }, (_, i) => b.record({ x: 40, y: 9 + i }, "down", 16 * (33 + i))),
    ];
    expect(sent.every((s) => s === null)).toBe(true); // under the interval: still collecting
    expect(b.record({ x: 40, y: 24 }, "down", T)).toEqual({
      points: [
        { x: 40, y: 8 },
        { x: 40, y: 24 },
      ],
      facing: "down",
    });
  });

  it("sends the final position once after stopping, then nothing", () => {
    const b = new PathBatcher();
    b.record({ x: 8, y: 8 }, "down", 0);
    b.record({ x: 24, y: 8 }, "right", 100);
    expect(b.record({ x: 24, y: 8 }, "right", T)).toEqual({ points: [{ x: 24, y: 8 }], facing: "right" });
    expect(b.record({ x: 24, y: 8 }, "right", 3 * T)).toBeNull();
  });

  it("sends a turn on the spot", () => {
    const b = new PathBatcher();
    b.record({ x: 8, y: 8 }, "down", 0);
    expect(b.record({ x: 8, y: 8 }, "left", T)).toEqual({ points: [{ x: 8, y: 8 }], facing: "left" });
  });

  it("never sends more points than a message may carry", () => {
    const b = new PathBatcher();
    b.record({ x: 0, y: 0 }, "down", 0);
    // A zig-zag: every step a turn.
    for (let i = 1; i <= 40; i++) b.record({ x: i, y: i % 2 }, "right", i);
    const sent = b.record({ x: 40, y: 0 }, "right", T);
    expect(sent?.points.length).toBeLessThanOrEqual(MAX_PATH_POINTS);
    expect(sent?.points.at(-1)).toEqual({ x: 40, y: 0 });
  });

  it("starts over from the current position after a reconnect", () => {
    const b = new PathBatcher();
    b.record({ x: 8, y: 8 }, "down", 0);
    b.reset();
    expect(b.record({ x: 8, y: 8 }, "down", 10)).toEqual({ points: [{ x: 8, y: 8 }], facing: "down" });
  });
});
