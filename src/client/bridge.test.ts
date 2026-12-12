import { describe, expect, it, vi } from "vitest";
import { arriveBy, createBridge, onTheWayLine, whenPlaying } from "./bridge";

describe("bridge", () => {
  it("delivers events to subscribers", () => {
    const bridge = createBridge();
    const open = vi.fn();
    const closed = vi.fn();
    bridge.on("laptop:open", open);
    bridge.on("panel:closed", closed);
    bridge.emit("laptop:open", undefined);
    expect(open).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
  });

  it("stops delivering after unsubscribe", () => {
    const bridge = createBridge();
    const handler = vi.fn();
    const off = bridge.on("panel:closed", handler);
    off();
    bridge.emit("panel:closed", undefined);
    expect(handler).not.toHaveBeenCalled();
  });

  it("keeps separate bridges independent", () => {
    const a = createBridge();
    const b = createBridge();
    const handler = vi.fn();
    b.on("laptop:open", handler);
    a.emit("laptop:open", undefined);
    expect(handler).not.toHaveBeenCalled();
  });

  it("replays the last payload to a late subscriber that asks for it", () => {
    const bridge = createBridge();
    const where = { place: { kind: "area" as const, id: "hauz-khas" }, zone: null };
    bridge.emit("world:entered", where);
    const plain = vi.fn();
    const late = vi.fn();
    const later = vi.fn();
    bridge.on("world:entered", plain);
    bridge.on("world:entered", late, { replay: true });
    bridge.on("world:entered", later, { replay: true });
    expect(plain).not.toHaveBeenCalled();
    expect(late).toHaveBeenCalledWith(where);
    expect(later).toHaveBeenCalledWith(where);
  });

  it("replays nothing when the event never fired", () => {
    const handler = vi.fn();
    createBridge().on("world:entered", handler, { replay: true });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("arriveBy", () => {
  it("counts the trip's time left on the server's clock from this browser's now", () => {
    // The server's clock is an hour ahead of this browser's; only the gap matters.
    const at = arriveBy({ trip: { arrivesAt: 3_600_000 + 12_000 }, now: 3_600_000 }, 1_000);
    expect(at).toBeGreaterThanOrEqual(13_000);
    expect(at).toBeLessThan(14_000);
  });

  it("never waits for a trip that already ended", () => {
    const at = arriveBy({ trip: { arrivesAt: 5_000 }, now: 9_000 }, 1_000);
    expect(at).toBeLessThan(2_000);
  });
});

describe("onTheWayLine", () => {
  it("says at least one minute is left", () => {
    expect(onTheWayLine(10, 1_000)).toContain("1 min");
    expect(onTheWayLine(5_000, 1_000)).toContain("5 min");
  });

  it("holds the game's first server calls until a signed-in Player has a Life", async () => {
    const bridge = createBridge();
    let ready = false;
    void whenPlaying(bridge).then(() => {
      ready = true;
    });
    await Promise.resolve();
    expect(ready).toBe(false);
    bridge.emit("life:ready", undefined);
    await Promise.resolve();
    expect(ready).toBe(true);
    // A scene that asks after the Life is ready goes straight on.
    await expect(whenPlaying(bridge)).resolves.toBeUndefined();
  });
});
