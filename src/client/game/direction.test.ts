import { describe, expect, it } from "vitest";
import { directionFromVelocity } from "./direction";

describe("directionFromVelocity", () => {
  it("faces the dominant axis", () => {
    expect(directionFromVelocity(-10, 2)).toBe("left");
    expect(directionFromVelocity(10, -2)).toBe("right");
    expect(directionFromVelocity(1, -10)).toBe("up");
    expect(directionFromVelocity(1, 10)).toBe("down");
  });

  it("keeps the fallback when still", () => {
    expect(directionFromVelocity(0, 0, "up")).toBe("up");
  });
});
