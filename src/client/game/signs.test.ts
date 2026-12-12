import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { registerSign, signBoxes } from "./signs";

const sign = (x: number, y: number) => ({ active: true, getBounds: () => ({ x, y, width: 30, height: 8 }) });

describe("sign registry", () => {
  it("gives the boxes of a scene's signs, and none for a scene without", () => {
    const scene = {} as Phaser.Scene;
    registerSign(scene, sign(10, 20));
    registerSign(scene, sign(50, 20));
    expect(signBoxes(scene)).toEqual([
      { x: 10, y: 20, w: 30, h: 8 },
      { x: 50, y: 20, w: 30, h: 8 },
    ]);
    expect(signBoxes({} as Phaser.Scene)).toEqual([]);
  });

  it("drops signs destroyed when the scene restarted", () => {
    const scene = {} as Phaser.Scene;
    const old = sign(10, 20);
    registerSign(scene, old);
    old.active = false;
    registerSign(scene, sign(70, 20));
    expect(signBoxes(scene)).toEqual([{ x: 70, y: 20, w: 30, h: 8 }]);
  });
});
