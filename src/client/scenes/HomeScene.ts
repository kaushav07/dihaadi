import Phaser from "phaser";
import { ASSETS, LAYERS } from "../game/assets";
import { WALK_SPEED } from "../game/constants";
import { type Direction, directionFromVelocity } from "../game/direction";
import { integerZoom } from "../game/grid";

export class HomeScene extends Phaser.Scene {
  private map!: Phaser.Tilemaps.Tilemap;
  private avatar!: Phaser.Physics.Arcade.Sprite;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };

  private facing: Direction = "down";

  constructor() {
    super("home");
  }

  create(): void {
    this.map = this.make.tilemap({ key: ASSETS.homeMap });
    const tileset = this.map.addTilesetImage(ASSETS.tileset, ASSETS.tileset);
    if (!tileset) throw new Error(`Tileset "${ASSETS.tileset}" missing from the Home map`);
    this.map.createLayer(LAYERS.floor, tileset);
    const walls = this.map.createLayer(LAYERS.walls, tileset);
    const furniture = this.map.createLayer(LAYERS.furniture, tileset);

    const spawn = this.map.findObject(LAYERS.objects, (o) => o.name === "spawn");
    const half = this.map.tileWidth / 2;
    this.avatar = this.physics.add.sprite((spawn?.x ?? 0) + half, (spawn?.y ?? 0) + half, ASSETS.avatar, 0);
    // A small body at the feet lets the avatar slide along walls without catching on corners.
    this.avatar.body?.setSize(10, 8).setOffset(3, 8);

    for (const layer of [walls, furniture]) {
      if (!layer) continue;
      layer.setCollisionByExclusion([-1]);
      this.physics.add.collider(this.avatar, layer);
    }

    this.createAnimations();

    const kb = this.input.keyboard;
    if (!kb) throw new Error("Keyboard input unavailable");
    this.keys = {
      cursors: kb.createCursorKeys(),
      w: kb.addKey("W"),
      a: kb.addKey("A"),
      s: kb.addKey("S"),
      d: kb.addKey("D"),
    };

    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this),
    );
  }

  update(): void {
    const { cursors, w, a, s, d } = this.keys;
    const dx = Number(cursors.right.isDown || d.isDown) - Number(cursors.left.isDown || a.isDown);
    const dy = Number(cursors.down.isDown || s.isDown) - Number(cursors.up.isDown || w.isDown);
    this.avatar.setVelocity(dx, dy);
    this.avatar.body?.velocity.normalize().scale(WALK_SPEED);
    this.animate();
  }

  /** Sheet rows are down, left, right, up; frame 0 of each row is the idle pose. */
  private createAnimations(): void {
    const rows: Direction[] = ["down", "left", "right", "up"];
    rows.forEach((dir, row) => {
      if (this.anims.exists(`walk-${dir}`)) return;
      this.anims.create({
        key: `walk-${dir}`,
        frames: [row * 3 + 1, row * 3, row * 3 + 2, row * 3].map((frame) => ({ key: ASSETS.avatar, frame })),
        frameRate: 8,
        repeat: -1,
      });
    });
  }

  private animate(): void {
    const { x, y } = this.avatar.body?.velocity ?? { x: 0, y: 0 };
    if (x === 0 && y === 0) {
      this.avatar.anims.stop();
      this.avatar.setFrame(["down", "left", "right", "up"].indexOf(this.facing) * 3);
      return;
    }
    this.facing = directionFromVelocity(x, y, this.facing);
    this.avatar.anims.play(`walk-${this.facing}`, true);
  }

  /** Centre the room and zoom to the largest whole number that fits. */
  private fitCamera(): void {
    const cam = this.cameras.main;
    cam.setZoom(integerZoom(this.scale.width, this.scale.height, this.map.widthInPixels, this.map.heightInPixels));
    cam.centerOn(this.map.widthInPixels / 2, this.map.heightInPixels / 2);
  }
}
