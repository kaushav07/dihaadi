import Phaser from "phaser";
import { ASSETS } from "../game/assets";
import { TILE_SIZE } from "../game/constants";
import { fetchLocation } from "../net/api";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2, "Dihaadi\nBerozgaari se Boss tak", {
        align: "center",
        fontSize: "24px",
        color: "#f4f1de",
      })
      .setOrigin(0.5);

    this.load.image(ASSETS.tileset, "assets/placeholder/tileset.png");
    this.load.spritesheet(ASSETS.avatar, "assets/placeholder/avatar.png", {
      frameWidth: TILE_SIZE,
      frameHeight: TILE_SIZE,
    });
    this.load.tilemapTiledJSON(ASSETS.homeMap, "assets/maps/home-room.json");
    this.load.tilemapTiledJSON(ASSETS.officeMap, "assets/maps/office-hub.json");
    this.load.tilemapTiledJSON(ASSETS.stationMap, "assets/maps/metro-station.json");
  }

  /** Start where the Player is: Home, on the map while travelling, or inside a station or office. */
  create(): void {
    // Dev only: `?scene=map` jumps straight to the NCR Map (handy for screenshots).
    if (import.meta.env.DEV && new URLSearchParams(location.search).get("scene") === "map") {
      this.scene.start("map");
      return;
    }
    fetchLocation()
      .then((found) => {
        const view = found?.location;
        if (!view || (!view.trip && view.place.kind === "home")) this.scene.start("home");
        else if (view.trip) this.scene.start("map");
        else this.scene.start("interior", { place: view.place });
      })
      .catch(() => this.scene.start("home"));
  }
}
