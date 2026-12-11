import { describe, expect, it } from "vitest";
import type { OutletKind } from "../schema/world";
import { doorFront, reachableFrom, type WalkMap } from "./neighbourhood";
import { padFor, padRoom } from "./room-fit";
import { generateVenue } from "./venue";

const KINDS: OutletKind[] = [
  "cafe",
  "qsr",
  "restaurant",
  "bar",
  "hotel",
  "bookstore",
  "mall",
  "cinema",
  "sweets",
  "bakery",
  "store",
  "dhaba",
];
const PADS = [padFor(0, 0), padFor(1, 0), padFor(6, 0), padFor(0, 5), padFor(7, 4)];

/** Everything reachable before padding is reachable after, and the edge stays walled. */
function expectSamePlay(
  before: WalkMap,
  after: WalkMap,
  shift: (t: { x: number; y: number }) => { x: number; y: number },
  label: string,
) {
  const r0 = reachableFrom(before, before.spawn);
  const r1 = reachableFrom(after, after.spawn);
  const k0 = (t: { x: number; y: number }) => t.y * before.width + t.x;
  const k1 = (t: { x: number; y: number }) => t.y * after.width + t.x;
  for (let y = 0; y < before.height; y++)
    for (let x = 0; x < before.width; x++)
      if (r0.has(k0({ x, y }))) expect(r1.has(k1(shift({ x, y }))), `${label}: ${x},${y} cut off`).toBe(true);
  for (const d of after.doors) expect(r1.has(k1(doorFront(d))), `${label}: door ${d.label}`).toBe(true);
  for (let x = 0; x < after.width; x++) {
    expect(after.collide[k1({ x, y: 0 })]).toBe(true);
    expect(after.collide[k1({ x, y: after.height - 1 })]).toBe(true);
  }
  for (let y = 0; y < after.height; y++) {
    expect(after.collide[k1({ x: 0, y })]).toBe(true);
    expect(after.collide[k1({ x: after.width - 1, y })]).toBe(true);
  }
}

describe("padRoom", () => {
  it("keeps every room playable, however much floor is added", () => {
    for (const kind of KINDS)
      for (const pad of PADS) {
        const v = generateVenue({ kind: "outlet", outlet: { name: `Test ${kind}`, kind }, seed: `pad:${kind}` });
        const { map, shift } = padRoom(v, pad);
        expect(map.width).toBe(v.width + pad.left + pad.right);
        expect(map.height).toBe(v.height + pad.bottom);
        expectSamePlay(v, map, shift, `${kind} padded ${JSON.stringify(pad)}`);
      }
    const office = generateVenue({ kind: "office", label: "Macrosoft" });
    const padded = padRoom(office, padFor(9, 6));
    expectSamePlay(office, padded.map, padded.shift, "office padded");
  });

  it("moves everything in the room with it", () => {
    const v = generateVenue({ kind: "outlet", outlet: { name: "Haldiram's", kind: "restaurant" }, seed: "pad:move" });
    const { map, shift } = padRoom(v, { left: 2, right: 3, bottom: 4 });
    expect(map.doors.map((d) => d.tile)).toEqual(v.doors.map((d) => shift(d.tile)));
    expect(map.npcs.map((n) => n.tile)).toEqual(v.npcs.map((n) => shift(n.tile)));
    expect(map.spawn).toEqual(shift(v.spawn));
    // The exit stays in the bottom wall.
    for (const d of map.doors.filter((dd) => dd.target === "exit")) expect(d.tile.y).toBe(map.height - 1);
    // What was there is still there.
    const at = (m: { width: number }, t: { x: number; y: number }) => t.y * m.width + t.x;
    for (let y = 0; y < v.height; y++)
      for (let x = 0; x < v.width; x++) {
        const to = shift({ x, y });
        expect(map.deco[at(map, to)]).toBe(v.deco[at(v, { x, y })]);
        expect(map.collide[at(map, to)]).toBe(v.collide[at(v, { x, y })]);
      }
  });

  it("changes nothing with no padding", () => {
    const v = generateVenue({ kind: "outlet", outlet: { name: "Chai Point", kind: "cafe" }, seed: "pad:none" });
    expect(padRoom(v, padFor(0, 0)).map).toBe(v);
  });
});
