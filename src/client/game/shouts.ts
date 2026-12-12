import Phaser from "phaser";
import type { StreetNpc } from "../../shared/world/neighbourhood";
import { clearOfBubbles, clearOfSigns, type Showing } from "./bubbles";
import { TILE_SIZE, UI_TOP } from "./constants";
import { tileCenter } from "./grid";
import { signBoxes } from "./signs";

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
  let showing: Showing[] = [];
  scene.time.addEvent({
    delay: EVERY_MS,
    loop: true,
    callback: () => {
      const view = scene.cameras.main.worldView;
      const now = scene.time.now;
      showing = showing.filter((b) => b.until > now);
      const near = crowd.filter((n) => {
        const at = tileCenter(n.tile);
        return view.contains(at.x, at.y) && clearOfBubbles(at, showing, now);
      });
      const who = near[Math.floor(Math.random() * near.length)];
      const line = who?.lines?.[Math.floor(Math.random() * who.lines.length)];
      if (!who || !line) return;
      const at = tileCenter(who.tile);
      showing.push({ ...at, until: now + SHOW_MS });
      speechBubble(scene, at, line);
    },
  });
}

/** A speech bubble over a tile centre that drifts up and fades after a couple of seconds. */
export function speechBubble(scene: Phaser.Scene, at: { x: number; y: number }, line: string, showMs = SHOW_MS): void {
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
  // A hawker at the edge of the screen: slide the bubble in so it is not cut off.
  const view = scene.cameras.main.worldView;
  const half = text.displayWidth / 2;
  if (view.width > half * 2) text.x = Phaser.Math.Clamp(text.x, view.x + half, view.right - half);
  // Near the top of the view it would sit under the HUD: hang it below the speaker instead.
  const hudBottom = view.y + UI_TOP / scene.cameras.main.zoom;
  if (text.y - text.displayHeight < hudBottom) text.setOrigin(0.5, 0).setY(at.y + TILE_SIZE / 2);
  // In a mall or market the next shop's sign may be just over the speaker: slip above or under it.
  const box = text.getBounds();
  text.y += clearOfSigns({ x: box.x, y: box.y, w: box.width, h: box.height }, signBoxes(scene), hudBottom);
  scene.tweens.add({
    targets: text,
    y: text.y - 4,
    alpha: { from: 1, to: 0 },
    delay: showMs - 400,
    duration: 400,
    ease: Phaser.Math.Easing.Quadratic.In,
    onComplete: () => text.destroy(),
  });
}
