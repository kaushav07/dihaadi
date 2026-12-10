import Phaser from "phaser";
import { ASSETS } from "../game/assets";
import { TILE_SIZE } from "../game/constants";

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
  }

  create(): void {
    this.scene.start("home");
  }
}
