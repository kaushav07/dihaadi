import type Phaser from "phaser";
import { UI_TOP } from "./constants";

/** World pixels kept between the top bar and a pinned sign. */
const GAP = 2;

/**
 * How far (world pixels) to move a sign whose top edge is at `signTop` so it clears the top bar,
 * given the top of the camera's view and its zoom. Zero when it already shows below the bar.
 */
export function hudPinOffset(signTop: number, viewTop: number, zoom: number): number {
  return Math.max(0, viewTop + UI_TOP / zoom + GAP - signTop);
}

type Pinnable = Phaser.GameObjects.Components.Transform &
  Phaser.GameObjects.Components.Depth & { getTopCenter(): { y: number } };

/**
 * Keeps a room's title (and whatever is hung with it) readable: when the camera crops the top of
 * the room so the sign would sit under the top bar, the group slides down together to just
 * below it, drawn over the room; with the top of the room in view it stays on its wall.
 */
export function pinBelowHud(scene: Phaser.Scene, signs: Pinnable[]): void {
  if (signs.length === 0) return;
  const home = signs.map((s) => ({ y: s.y, depth: s.depth }));
  const top = Math.min(...signs.map((s) => s.getTopCenter().y));
  const place = () => {
    const cam = scene.cameras.main;
    const dy = hudPinOffset(top, cam.worldView.y, cam.zoom);
    signs.forEach((s, i) => {
      const at = home[i];
      if (!at) return;
      s.setY(at.y + dy);
      s.setDepth(dy > 0 ? 60 + at.depth / 100 : at.depth);
    });
  };
  place();
  // Phaser.Scenes.Events.POST_UPDATE and SHUTDOWN, by name so this file loads without Phaser.
  scene.events.on("postupdate", place);
  scene.events.once("shutdown", () => scene.events.off("postupdate", place));
}
