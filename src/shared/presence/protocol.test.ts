import { describe, expect, it } from "vitest";
import {
  clampPosition,
  locationIdSchema,
  MAX_PATH_POINTS,
  parseClientMessage,
  parseServerMessage,
  WORLD_MAX,
} from "./protocol";

describe("presence protocol", () => {
  it("accepts a valid move", () => {
    const msg = parseClientMessage('{"type":"move","x":10,"y":20,"facing":"left"}');
    expect(msg).toEqual({ type: "move", x: 10, y: 20, facing: "left" });
  });

  it.each([
    "not json",
    "{}",
    '{"type":"chat","text":"hi"}',
    '{"type":"move","x":"1","y":2,"facing":"up"}',
    '{"type":"move","x":1,"y":2,"facing":"sideways"}',
    '{"type":"move","x":null,"y":2,"facing":"up"}',
  ])("rejects %s", (raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });

  it("rejects binary frames", () => {
    expect(parseClientMessage(new ArrayBuffer(4))).toBeNull();
  });

  it("round-trips server messages", () => {
    const player = { id: "p1", name: "Asha", x: 1, y: 2, facing: "down" };
    expect(parseServerMessage(JSON.stringify({ type: "join", player }))).toEqual({
      type: "join",
      player,
    });
    expect(parseServerMessage('{"type":"error","code":"room_full"}')).toEqual({
      type: "error",
      code: "room_full",
    });
    expect(parseServerMessage('{"type":"error","code":"nope"}')).toBeNull();
  });

  it("clamps and rounds positions into the world", () => {
    expect(clampPosition({ x: -5, y: WORLD_MAX + 100, facing: "up" })).toEqual({
      x: 0,
      y: WORLD_MAX,
      facing: "up",
    });
    expect(clampPosition({ x: 1.6, y: 2.4, facing: "up" })).toMatchObject({ x: 2, y: 2 });
  });

  it("requires kebab-case location ids", () => {
    expect(locationIdSchema.safeParse("toggle-hq").success).toBe(true);
    expect(locationIdSchema.safeParse("Toggle_HQ").success).toBe(false);
    expect(locationIdSchema.safeParse("a--b").success).toBe(false);
  });

  it("accepts a batched path of points with the facing at its end", () => {
    const msg = parseClientMessage('{"type":"path","points":[{"x":8,"y":8},{"x":24,"y":8}],"facing":"right"}');
    expect(msg).toEqual({
      type: "path",
      points: [
        { x: 8, y: 8 },
        { x: 24, y: 8 },
      ],
      facing: "right",
    });
  });

  it("rejects an empty path, or one longer than a batch may be", () => {
    expect(parseClientMessage('{"type":"path","points":[],"facing":"up"}')).toBeNull();
    const long = Array.from({ length: MAX_PATH_POINTS + 1 }, (_, i) => ({ x: i, y: 0 }));
    expect(parseClientMessage(JSON.stringify({ type: "path", points: long, facing: "up" }))).toBeNull();
  });

  it("relays a path to the others", () => {
    const msg = { type: "path", id: "p1", points: [{ x: 1, y: 2 }], facing: "down" };
    expect(parseServerMessage(JSON.stringify(msg))).toEqual(msg);
  });
});
