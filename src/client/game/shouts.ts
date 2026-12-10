import Phaser from "phaser";
import type { StreetNpc } from "../../shared/world/neighbourhood";
import { TILE_SIZE } from "./constants";
import { tileCenter } from "./grid";

/** How often someone in view calls out, in milliseconds. */
const EVERY_MS = 1600;
/** How long a shout stays up. */
const SHOW_MS = 2200;

/** The people who shout: hawkers and shopkeepers standing at their stalls with lines of their own. */
export function shouters(npcs: StreetNpc[]): StreetNpc[] {
  return npcs.filter((n) => !n.wander && n.lines && n.lines.length > 0 && n.lineSetId !== "zone.guide");
}

/**
 * Market hawkers calling out now and then: a speech bubble with one of their lines over
 * someone on screen. Nothing happens in a place without hawkers.
 */
export function startShouts(scene: Phaser.Scene, npcs: StreetNpc[]): void {
  const crowd = shouters(npcs);
  if (crowd.length === 0) return;
  scene.time.addEvent({
    delay: EVERY_MS,
    loop: true,
    callback: () => {
      const view = scene.cameras.main.worldView;
      const near = crowd.filter((n) => {
        const at = tileCenter(n.tile);
        return view.contains(at.x, at.y);
      });
      const who = near[Math.floor(Math.random() * near.length)];
      const line = who?.lines?.[Math.floor(Math.random() * who.lines.length)];
      if (!who || !line) return;
      const at = tileCenter(who.tile);
      const text = scene.add
        .text(at.x, at.y - TILE_SIZE, line, {
          fontFamily: "system-ui, sans-serif",
          fontSize: "6px",
          color: "#1b1b2f",
          backgroundColor: "#fffbe6",
          padding: { x: 2, y: 1 },
          wordWrap: { width: 90 },
          resolution: 4 * Math.max(1, window.devicePixelRatio || 1),
        })
        .setOrigin(0.5, 1)
        .setDepth(30);
      scene.tweens.add({
        targets: text,
        y: text.y - 4,
        alpha: { from: 1, to: 0 },
        delay: SHOW_MS - 400,
        duration: 400,
        ease: Phaser.Math.Easing.Quadratic.In,
        onComplete: () => text.destroy(),
      });
    },
  });
}
