import type Phaser from "phaser";
import { wipe } from "../juice";

let busy = false;

/** Switch scenes behind the auto-rickshaw wipe. Extra calls while one is running are ignored. */
export function goTo(scene: Phaser.Scene, key: string, data?: object): void {
  if (busy) return;
  busy = true;
  void wipe(() => scene.scene.start(key, data)).finally(() => {
    busy = false;
  });
}
