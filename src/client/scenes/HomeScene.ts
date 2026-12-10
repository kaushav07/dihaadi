import Phaser from "phaser";
import type { Bridge } from "../bridge";
import { ASSETS, LAYERS } from "../game/assets";
import { WALK_SPEED } from "../game/constants";
import { type Direction, directionFromVelocity } from "../game/direction";
import { integerZoom, isAdjacent, pixelToTile, type Tile, tileCenter } from "../game/grid";
import { findPath } from "../game/pathfinding";

type MapLayer = NonNullable<ReturnType<Phaser.Tilemaps.Tilemap["createLayer"]>>;

export class HomeScene extends Phaser.Scene {
  private map!: Phaser.Tilemaps.Tilemap;
  private avatar!: Phaser.Physics.Arcade.Sprite;
  private walls!: MapLayer;
  private furniture!: MapLayer;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };

  private facing: Direction = "down";
  /** Remaining tiles of a click/tap-to-move route. */
  private path: Tile[] = [];
  private bridge!: Bridge;
  private laptopTile!: Tile;
  /** True while a UI panel covers the game; the avatar stands still. */
  private panelOpen = false;
  private interactKeys!: Phaser.Input.Keyboard.Key[];
  private onArrive: (() => void) | null = null;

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

    if (!walls || !furniture) throw new Error("Home map needs walls and furniture layers");
    this.walls = walls;
    this.furniture = furniture;
    for (const layer of [walls, furniture]) {
      layer.setCollisionByExclusion([-1]);
      this.physics.add.collider(this.avatar, layer);
    }

    this.createAnimations();

    const laptop = this.map.findObject(LAYERS.objects, (o) => o.name === "laptop");
    if (!laptop) throw new Error("Home map needs a laptop object");
    this.laptopTile = pixelToTile(laptop.x ?? 0, laptop.y ?? 0);
    this.bridge = this.registry.get("bridge") as Bridge;
    const offClosed = this.bridge.on("panel:closed", () => {
      this.panelOpen = false;
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offClosed);

    const kb = this.input.keyboard;
    if (!kb) throw new Error("Keyboard input unavailable");
    this.keys = {
      cursors: kb.createCursorKeys(),
      w: kb.addKey("W"),
      a: kb.addKey("A"),
      s: kb.addKey("S"),
      d: kb.addKey("D"),
    };
    this.interactKeys = [kb.addKey("E"), kb.addKey("SPACE")];

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this),
    );

    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this),
    );
  }

  update(): void {
    if (this.panelOpen) {
      this.cancelRoute();
      this.avatar.setVelocity(0, 0);
      this.animate();
      return;
    }
    if (
      this.interactKeys.some((k) => Phaser.Input.Keyboard.JustDown(k)) &&
      isAdjacent(this.avatarTile(), this.laptopTile)
    ) {
      this.openLaptop();
      return;
    }
    const { cursors, w, a, s, d } = this.keys;
    const dx = Number(cursors.right.isDown || d.isDown) - Number(cursors.left.isDown || a.isDown);
    const dy = Number(cursors.down.isDown || s.isDown) - Number(cursors.up.isDown || w.isDown);
    if (dx !== 0 || dy !== 0) {
      this.cancelRoute();
      this.avatar.setVelocity(dx, dy);
    } else {
      this.followRoute();
    }
    this.avatar.body?.velocity.normalize().scale(WALK_SPEED);
    this.animate();
  }

  private isBlocked = (x: number, y: number): boolean => this.walls.hasTileAt(x, y) || this.furniture.hasTileAt(x, y);

  private avatarTile(): Tile {
    const c = this.avatar.body?.center ?? this.avatar;
    return pixelToTile(c.x, c.y);
  }

  private cancelRoute(): void {
    this.path = [];
    this.onArrive = null;
  }

  private walkTo(target: Tile, onArrive: (() => void) | null = null): void {
    const path = findPath(
      { width: this.map.width, height: this.map.height, isBlocked: this.isBlocked },
      this.avatarTile(),
      target,
    );
    this.path = path ?? [];
    this.onArrive = path ? onArrive : null;
    if (path && path.length === 0) this.finishRoute();
  }

  private finishRoute(): void {
    const done = this.onArrive;
    this.cancelRoute();
    done?.();
  }

  /** Steer the avatar toward the next tile centre on the route. */
  private followRoute(): void {
    const next = this.path[0];
    const body = this.avatar.body;
    if (!next || !body) {
      this.avatar.setVelocity(0, 0);
      return;
    }
    const goal = tileCenter(next);
    const dx = goal.x - body.center.x;
    const dy = goal.y - body.center.y;
    if (Math.hypot(dx, dy) < 1.5) {
      this.path.shift();
      if (this.path.length === 0) {
        this.avatar.setVelocity(0, 0);
        this.finishRoute();
        return;
      }
      this.followRoute();
      return;
    }
    this.avatar.setVelocity(dx, dy);
  }

  private openLaptop(): void {
    this.cancelRoute();
    this.panelOpen = true;
    this.bridge.emit("laptop:open", undefined);
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.panelOpen) return;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const tile = pixelToTile(world.x, world.y);
    const onLaptop = tile.x === this.laptopTile.x && tile.y === this.laptopTile.y;
    this.walkTo(tile, onLaptop ? () => this.openLaptop() : null);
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
