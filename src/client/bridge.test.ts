import { describe, expect, it, vi } from "vitest";
import { createBridge } from "./bridge";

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
});
