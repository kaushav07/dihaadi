import Phaser from "phaser";
import { ASSETS, LAYERS } from "../game/assets";
import { integerZoom } from "../game/grid";

export class HomeScene extends Phaser.Scene {
  private map!: Phaser.Tilemaps.Tilemap;

  constructor() {
    super("home");
  }

  create(): void {
    this.map = this.make.tilemap({ key: ASSETS.homeMap });
    const tileset = this.map.addTilesetImage(ASSETS.tileset, ASSETS.tileset);
    if (!tileset) throw new Error(`Tileset "${ASSETS.tileset}" missing from the Home map`);
    this.map.createLayer(LAYERS.floor, tileset);
    this.map.createLayer(LAYERS.walls, tileset);
    this.map.createLayer(LAYERS.furniture, tileset);

    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this),
    );
  }

  /** Centre the room and zoom to the largest whole number that fits. */
  private fitCamera(): void {
    const cam = this.cameras.main;
    cam.setZoom(integerZoom(this.scale.width, this.scale.height, this.map.widthInPixels, this.map.heightInPixels));
    cam.centerOn(this.map.widthInPixels / 2, this.map.heightInPixels / 2);
  }
}
