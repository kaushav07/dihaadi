import Phaser from "phaser";
import { indoorFrames } from "../../shared/seasons/dressing";
import { padFor } from "../../shared/world/room-fit";
import { setSoundPlace } from "../audio";
import type { Spot } from "../audio/ambience";
import type { Bridge } from "../bridge";
import { ASSETS, LAYERS } from "../game/assets";
import { UI_BOTTOM, UI_TOP, WALK_SPEED } from "../game/constants";
import { type Direction, directionFromVelocity } from "../game/direction";
import { isAdjacent, pixelToTile, type Tile, tileCenter } from "../game/grid";
import { findPath } from "../game/pathfinding";
import { padTiledMap, type TiledMap } from "../game/tiled-pad";
import { dayHere } from "../game/world-day";
import { coverZoom, roomFit } from "../game/zoom";
import { animateDecor, tileFrame } from "./season-fx";
import { goTo } from "./transition";

type MapLayer = NonNullable<ReturnType<Phaser.Tilemaps.Tilemap["createLayer"]>>;

/** Something in the room the Player uses by standing next to it and pressing E/Space, or by clicking it. */
export type Interactable = { tile: Tile; use: () => void };

/** Sheet rows are down, left, right, up; frame 0 of each row is the idle pose. */
export const AVATAR_ROWS: Direction[] = ["down", "left", "right", "up"];

/** Registers the avatar walk animations once per game. */
export function createAvatarAnimations(scene: Phaser.Scene): void {
  AVATAR_ROWS.forEach((dir, row) => {
    if (scene.anims.exists(`walk-${dir}`)) return;
    scene.anims.create({
      key: `walk-${dir}`,
      frames: [row * 3 + 1, row * 3, row * 3 + 2, row * 3].map((frame) => ({ key: ASSETS.avatar, frame })),
      frameRate: 8,
      repeat: -1,
    });
  });
}

/**
 * A walkable Tiled room (Home, an office, a metro station): the avatar walks with
 * WASD/arrows or click-to-move, collides with `walls` and `furniture`, and uses
 * the room's interactables. Subclasses pick the map and add interactables.
 */
export abstract class RoomScene extends Phaser.Scene {
  protected map!: Phaser.Tilemaps.Tilemap;
  protected avatar!: Phaser.Physics.Arcade.Sprite;
  protected bridge!: Bridge;
  protected facing: Direction = "down";
  /** True while a UI panel covers the game; the avatar stands still. */
  protected panelOpen = false;
  private walls!: MapLayer;
  private furniture!: MapLayer;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  /** Remaining tiles of a click/tap-to-move route. */
  private path: Tile[] = [];
  private interactKeys!: Phaser.Input.Keyboard.Key[];
  private onArrive: (() => void) | null = null;
  private interactables: Interactable[] = [];
  private breath: Phaser.Tweens.Tween | null = null;

  /** The Tiled map's cache key. */
  protected abstract mapKey(): string;

  /** Called at the end of `create`, once the map and avatar exist. */
  protected abstract setupRoom(): void;

  /** What the room sounds like: Home's fan by default. */
  protected soundSpot(): Spot {
    return "home";
  }

  /**
   * During a festival, lights or garlands on every other wall tile that faces open floor, drawn
   * as images so the bulbs twinkle as they do outside.
   */
  private hangFestiveLights(walls: MapLayer): void {
    const frames = indoorFrames(dayHere(null));
    if (frames.length === 0) return;
    const lights: { id: number; x: number; y: number }[] = [];
    for (let y = 0; y < this.map.height - 1; y++)
      for (let x = 0; x < this.map.width; x++) {
        if ((x + y) % 2 !== 0 || !walls.hasTileAt(x, y) || walls.hasTileAt(x, y + 1)) continue;
        lights.push({ id: frames[Math.floor(x / 2) % frames.length] as number, x, y });
      }
    animateDecor(this, lights, (id) => tileFrame(this, id), ASSETS.tileset, this.map.tileWidth, walls.depth + 1);
  }

  create(): void {
    this.panelOpen = false;
    this.path = [];
    this.interactables = [];
    this.map = this.make.tilemap({ key: this.fittedMapKey() });
    const tileset = this.map.addTilesetImage(ASSETS.tileset, ASSETS.tileset);
    if (!tileset) throw new Error(`Tileset "${ASSETS.tileset}" missing from map ${this.mapKey()}`);
    this.map.createLayer(LAYERS.floor, tileset);
    const walls = this.map.createLayer(LAYERS.walls, tileset);
    const furniture = this.map.createLayer(LAYERS.furniture, tileset);

    const spawn = this.findObject("spawn");
    const half = this.map.tileWidth / 2;
    this.avatar = this.physics.add.sprite((spawn?.x ?? 0) + half, (spawn?.y ?? 0) + half, ASSETS.avatar, 0);
    // A small body at the feet lets the avatar slide along walls without catching on corners.
    this.avatar.body?.setSize(10, 8).setOffset(3, 8);
    this.avatar.setDepth(10);

    if (!walls || !furniture) throw new Error(`Map ${this.mapKey()} needs walls and furniture layers`);
    this.walls = walls;
    this.furniture = furniture;
    this.hangFestiveLights(walls);
    for (const layer of [walls, furniture]) {
      layer.setCollisionByExclusion([-1]);
      this.physics.add.collider(this.avatar, layer);
    }

    createAvatarAnimations(this);

    this.bridge = this.registry.get("bridge") as Bridge;
    this.bridge.emit("scene:changed", this.scene.key);
    setSoundPlace(this.soundSpot());
    const offs = [
      this.bridge.on("panel:closed", () => {
        this.panelOpen = false;
      }),
      this.bridge.on("panel:opened", () => {
        this.panelOpen = true;
      }),
      this.bridge.on("nav:map", () => goTo(this, "map")),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
    });

    // Standing still, the avatar breathes; walking pauses it.
    this.breath = this.tweens.add({
      targets: this.avatar,
      scaleY: 1.06,
      scaleX: 0.97,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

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

    this.setupRoom();
  }

  update(): void {
    if (this.panelOpen) {
      this.cancelRoute();
      this.avatar.setVelocity(0, 0);
      this.animate();
      return;
    }
    if (this.interactKeys.some((k) => Phaser.Input.Keyboard.JustDown(k))) {
      const here = this.avatarTile();
      const target = this.interactables.find((i) => isAdjacent(here, i.tile));
      if (target) {
        this.cancelRoute();
        target.use();
        return;
      }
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

  /**
   * The room's map made the screen's shape (extra floor either side, or at the bottom on a
   * phone), cached under its own key, so the room fills the view with no dark margin.
   */
  private fittedMapKey(): string {
    const key = this.mapKey();
    const raw = this.cache.tilemap.get(key) as { format: number; data: TiledMap } | undefined;
    if (!raw?.data?.layers) return key;
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const { padW, padH } = roomFit(this.scale.width, free, raw.data.width, raw.data.height);
    if (padW === 0 && padH === 0) return key;
    const fitted = `${key}@${padW}x${padH}`;
    if (!this.cache.tilemap.exists(fitted))
      this.cache.tilemap.add(fitted, { format: raw.format, data: padTiledMap(raw.data, padFor(padW, padH)) });
    return fitted;
  }

  /**
   * Puts a piece of furniture (a tileset id) on the furniture layer at a tile, solid like the
   * rest. Returns false if the tile is taken.
   */
  protected placeFurniture(id: number, x: number, y: number): boolean {
    if (this.isBlocked(x, y)) return false;
    // Tiled maps number tiles from 1 (firstgid), so tileset id n is index n + 1.
    const tile = this.furniture.putTileAt(id + 1, x, y);
    tile?.setCollision(true, true, true, true);
    return tile !== null;
  }

  /** Takes away a piece put there by `placeFurniture`. */
  protected removeFurniture(x: number, y: number): void {
    this.furniture.removeTileAt(x, y);
  }

  /** A named object on the map's `objects` layer. */
  protected findObject(name: string): Phaser.Types.Tilemaps.TiledObject | null {
    return this.map.findObject(LAYERS.objects, (o) => o.name === name);
  }

  /** Makes a tile usable (from beside it, or by tapping it). */
  protected addInteractableAt(tile: Tile, use: () => void): void {
    this.interactables.push({ tile, use });
  }

  /** Takes away what `addInteractableAt` put on that tile. */
  protected removeInteractableAt(tile: Tile): void {
    this.interactables = this.interactables.filter((i) => i.tile.x !== tile.x || i.tile.y !== tile.y);
  }

  /** Makes the tile under a named map object usable. */
  protected addInteractable(objectName: string, use: () => void): void {
    const object = this.findObject(objectName);
    if (!object) throw new Error(`Map ${this.mapKey()} needs a "${objectName}" object`);
    this.interactables.push({ tile: pixelToTile(object.x ?? 0, object.y ?? 0), use });
  }

  private isBlocked = (x: number, y: number): boolean => this.walls.hasTileAt(x, y) || this.furniture.hasTileAt(x, y);

  protected avatarTile(): Tile {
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

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.panelOpen) return;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const tile = pixelToTile(world.x, world.y);
    const target = this.interactables.find((i) => i.tile.x === tile.x && i.tile.y === tile.y);
    this.walkTo(tile, target ? target.use : null);
  }

  private animate(): void {
    const { x, y } = this.avatar.body?.velocity ?? { x: 0, y: 0 };
    if (x === 0 && y === 0) {
      this.avatar.anims.stop();
      this.avatar.setFrame(AVATAR_ROWS.indexOf(this.facing) * 3);
      if (this.breath?.isPaused()) this.breath.resume();
      return;
    }
    if (this.breath && !this.breath.isPaused()) {
      this.breath.pause();
      this.avatar.setScale(1);
    }
    this.facing = directionFromVelocity(x, y, this.facing);
    this.avatar.anims.play(`walk-${this.facing}`, true);
  }

  /**
   * The room covers the whole space between the top bar and the tab bar (it was padded to the
   * screen's shape); if any of it is cropped the camera follows the Player. The strips under
   * the bars may show past the room, so the bars never hide a door.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const w = this.map.widthInPixels;
    const h = this.map.heightInPixels;
    const zoom = coverZoom(this.scale.width, free, this.map.width, this.map.height);
    cam.setZoom(zoom);
    cam.setBounds(0, -UI_TOP / zoom, w, h + (UI_TOP + UI_BOTTOM) / zoom);
    cam.startFollow(this.avatar, true);
  }
}
