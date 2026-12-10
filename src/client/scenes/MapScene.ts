import Phaser from "phaser";
import type { Place } from "../../shared/travel";
import type { Bridge } from "../bridge";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

/** The sea colour behind the diorama map, shown for a frame before the UI draws it. */
const SEA = 0x1a2f6b;

/**
 * The NCR Map (ADR 0002). The map itself is the diorama the UI draws (MapBoard), crisp at
 * any zoom; this scene tells the UI the map is showing and, when the Player arrives or taps
 * "go in", leaves for the place: Home itself, or the street of a hub or station.
 */
export class MapScene extends Phaser.Scene {
  constructor() {
    super("map");
  }

  create(): void {
    const bridge = this.registry.get("bridge") as Bridge;
    this.cameras.main.setBackgroundColor(SEA);
    const off = bridge.on("map:enter", (place) => this.enter(place));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
    bridge.emit("scene:changed", this.scene.key);
  }

  private enter(place: Place): void {
    if (place.kind === "home") goTo(this, "home");
    else goTo(this, "street", { place } satisfies StreetData);
  }
}
