import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIN_MOVE_INTERVAL_MS } from "../../shared/presence/protocol";
import { backoffDelay, PresenceClient, samePosition } from "./presence";

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 1; // WebSocket.OPEN
  sent: string[] = [];
  private handlers = new Map<string, ((e: unknown) => void)[]>();
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {}
  fire(type: string, event: unknown = {}) {
    for (const fn of this.handlers.get(type) ?? []) fn(event);
  }
}

const make = () =>
  new PresenceClient({
    locationId: "toggle-hq",
    playerId: "p1",
    name: "Asha",
    baseUrl: "http://localhost:5173/",
    createSocket: (url) => new FakeSocket(url) as unknown as WebSocket,
  });

const last = () => FakeSocket.instances[FakeSocket.instances.length - 1] as FakeSocket;

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.instances = [];
});
afterEach(() => vi.useRealTimers());

describe("backoffDelay", () => {
  it("grows exponentially and is capped", () => {
    const max = () => 1;
    expect(backoffDelay(0, max)).toBe(500);
    expect(backoffDelay(2, max)).toBe(2000);
    expect(backoffDelay(30, max)).toBe(15_000);
  });

  it("never drops below half the ceiling", () => {
    expect(backoffDelay(2, () => 0)).toBe(1000);
  });
});

describe("PresenceClient", () => {
  it("compares positions", () => {
    expect(samePosition({ x: 1, y: 2, facing: "up" }, { x: 1, y: 2, facing: "up" })).toBe(true);
    expect(samePosition({ x: 1, y: 2, facing: "up" }, { x: 1, y: 2, facing: "down" })).toBe(false);
  });

  it("connects over ws to the location with the Player's identity", () => {
    make().connect();
    expect(last().url).toBe("ws://localhost:5173/api/presence/toggle-hq?playerId=p1&name=Asha");
  });

  it("emits server events and ignores garbage", () => {
    const c = make();
    const seen: unknown[] = [];
    c.on("join", (p) => seen.push(p));
    c.on("move", (m) => seen.push(m));
    c.on("leave", (l) => seen.push(l));
    c.connect();
    const player = { id: "p2", name: "Ravi", x: 1, y: 1, facing: "up" };
    last().fire("message", { data: JSON.stringify({ type: "join", player }) });
    last().fire("message", {
      data: JSON.stringify({ type: "move", id: "p2", x: 3, y: 4, facing: "left" }),
    });
    last().fire("message", { data: JSON.stringify({ type: "leave", id: "p2" }) });
    last().fire("message", { data: "garbage" });
    expect(seen).toEqual([player, { id: "p2", x: 3, y: 4, facing: "left" }, { id: "p2" }]);
  });

  it("sends only changed positions, at most one per interval", () => {
    const c = make();
    c.connect();
    last().fire("open");
    c.updatePosition({ x: 1, y: 1, facing: "up" });
    vi.advanceTimersByTime(0);
    expect(last().sent).toHaveLength(1);
    c.updatePosition({ x: 1, y: 1, facing: "up" });
    c.updatePosition({ x: 2, y: 1, facing: "up" });
    c.updatePosition({ x: 3, y: 1, facing: "up" });
    vi.advanceTimersByTime(MIN_MOVE_INTERVAL_MS - 1);
    expect(last().sent).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(last().sent).toHaveLength(2);
    expect(JSON.parse(last().sent[1] as string)).toMatchObject({ x: 3 });
  });

  it("reconnects with backoff after an unexpected close", () => {
    const c = make();
    c.connect();
    last().fire("close", { code: 1006 });
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it("does not reconnect after the server rejects us", () => {
    const c = make();
    const errors: unknown[] = [];
    c.on("error", (e) => errors.push(e));
    c.connect();
    last().fire("message", { data: JSON.stringify({ type: "error", code: "room_full" }) });
    last().fire("close", { code: 4001 });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(errors).toEqual(["room_full"]);
  });

  it("sends a street path as one message, only while connected", () => {
    const c = make();
    c.connect();
    vi.stubGlobal("WebSocket", { OPEN: 1 });
    c.sendPath({
      points: [
        { x: 8, y: 8 },
        { x: 24, y: 8 },
      ],
      facing: "right",
    });
    expect(last().sent.map((m) => JSON.parse(m))).toEqual([
      {
        type: "path",
        points: [
          { x: 8, y: 8 },
          { x: 24, y: 8 },
        ],
        facing: "right",
      },
    ]);
    last().readyState = 3; // CLOSED
    c.sendPath({ points: [{ x: 40, y: 8 }], facing: "right" });
    expect(last().sent).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("emits others' street paths", () => {
    const c = make();
    const seen: unknown[] = [];
    c.on("path", (p) => seen.push(p));
    c.connect();
    last().fire("message", {
      data: JSON.stringify({ type: "path", id: "p2", points: [{ x: 1, y: 2 }], facing: "up" }),
    });
    expect(seen).toEqual([{ id: "p2", points: [{ x: 1, y: 2 }], facing: "up" }]);
  });
});
