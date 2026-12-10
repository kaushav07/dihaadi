import { describe, expect, it } from "vitest";
import { MAX_PLAYERS_PER_ROOM, MIN_MOVE_INTERVAL_MS } from "../shared/presence/protocol";
import { applyMove, hasRoom, moveAllowed, snapshotFor, spawn } from "./presence-room";

const asha = spawn({ playerId: "p1", name: "Asha" }, 0);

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
