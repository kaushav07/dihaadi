import type Phaser from "phaser";
import type { Box } from "./bubbles";

type Sign = { active: boolean; getBounds(): { x: number; y: number; width: number; height: number } };

const byScene = new WeakMap<Phaser.Scene, Sign[]>();

/** Notes a shop sign, banner or emblem, so speech bubbles can keep off it (see clearOfSigns). */
export function registerSign(scene: Phaser.Scene, sign: Sign): void {
  const list = (byScene.get(scene) ?? []).filter((s) => s.active);
  list.push(sign);
  byScene.set(scene, list);
}

/** Where the scene's signs are now, in world pixels (a scene restart's old ones dropped). */
export function signBoxes(scene: Phaser.Scene): Box[] {
  const list = (byScene.get(scene) ?? []).filter((s) => s.active);
  byScene.set(scene, list);
  return list.map((s) => {
    const b = s.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
}
