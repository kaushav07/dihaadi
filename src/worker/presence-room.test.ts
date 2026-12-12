import { describe, expect, it } from "vitest";
import { MAX_PLAYERS_PER_ROOM, MIN_MOVE_INTERVAL_MS, WORLD_MAX } from "../shared/presence/protocol";
import { applyMove, applyPath, hasRoom, moveAllowed, snapshotFor, spawn } from "./presence-room";

const asha = spawn({ playerId: "p1", name: "Asha" });

describe("move throttle", () => {
  it("blocks moves faster than the minimum interval", () => {
    expect(moveAllowed(1000, 1000 + MIN_MOVE_INTERVAL_MS - 1)).toBe(false);
    expect(moveAllowed(1000, 1000 + MIN_MOVE_INTERVAL_MS)).toBe(true);
  });
});

describe("room state", () => {
  it("accepts a move and broadcasts it", () => {
    const { next, broadcast } = applyMove(asha, { x: 5, y: 6, facing: "right" }, 1000);
    expect(next).toMatchObject({ x: 5, y: 6, facing: "right", lastMoveAt: 1000 });
    expect(broadcast).toEqual({ type: "move", id: "p1", x: 5, y: 6, facing: "right" });
  });

  it("ignores throttled moves and keeps the old state", () => {
    const { next, broadcast } = applyMove(asha, { x: 5, y: 6, facing: "up" }, 10);
    expect(next).toBe(asha);
    expect(broadcast).toBeNull();
  });

  it("ignores moves that change nothing", () => {
    const { broadcast } = applyMove(asha, { x: 0, y: 0, facing: "down" }, 5000);
    expect(broadcast).toBeNull();
  });

  it("clamps out-of-world coordinates", () => {
    const { next } = applyMove(asha, { x: -50, y: 1e9, facing: "up" }, 5000);
    expect(next.x).toBe(0);
    expect(next.y).toBeLessThan(1e9);
  });

  it("limits players per room", () => {
    expect(hasRoom(MAX_PLAYERS_PER_ROOM - 1)).toBe(true);
    expect(hasRoom(MAX_PLAYERS_PER_ROOM)).toBe(false);
  });

  it("snapshot lists everyone without internal fields", () => {
    expect(snapshotFor("p1", [asha])).toEqual({
      type: "snapshot",
      self: "p1",
      players: [{ id: "p1", name: "Asha", x: 0, y: 0, facing: "down" }],
    });
  });
});

describe("paths (streets)", () => {
  it("relays a batched path and ends at its last point", () => {
    const { next, broadcast } = applyPath(
      asha,
      [
        { x: 8, y: 8 },
        { x: 40, y: 8 },
        { x: 40, y: 24 },
      ],
      "down",
      1000,
    );
    expect(next).toMatchObject({ x: 40, y: 24, facing: "down", lastMoveAt: 1000 });
    expect(broadcast).toEqual({
      type: "path",
      id: "p1",
      points: [
        { x: 8, y: 8 },
        { x: 40, y: 8 },
        { x: 40, y: 24 },
      ],
      facing: "down",
    });
  });

  it("clamps and rounds every point, and drops repeats", () => {
    const { broadcast } = applyPath(
      asha,
      [
        { x: -4, y: 2.6 },
        { x: 0, y: 3 },
        { x: 1e9, y: 3 },
      ],
      "right",
      1000,
    );
    expect(broadcast).toMatchObject({
      points: [
        { x: 0, y: 3 },
        { x: WORLD_MAX, y: 3 },
      ],
    });
  });

  it("is throttled like moves, and ignored when it goes nowhere", () => {
    const moved = applyPath(asha, [{ x: 8, y: 8 }], "up", 1000).next;
    expect(applyPath(moved, [{ x: 16, y: 8 }], "up", 1000 + MIN_MOVE_INTERVAL_MS - 1).broadcast).toBeNull();
    expect(applyPath(moved, [{ x: 8, y: 8 }], "up", 5000).broadcast).toBeNull();
    // Turning on the spot is news.
    expect(applyPath(moved, [{ x: 8, y: 8 }], "left", 5000).broadcast).not.toBeNull();
  });
});
