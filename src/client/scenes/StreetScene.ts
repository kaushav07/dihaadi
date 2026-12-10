import Phaser from "phaser";
import { ncrMap } from "../../shared/map";
import type { Place } from "../../shared/travel";
import {
  doorFront,
  EMPTY,
  type GridTile,
  generateNeighbourhood,
  type Neighbourhood,
  type StreetDoor,
  type StreetPlace,
} from "../../shared/world/neighbourhood";
import type { Bridge } from "../bridge";
import { ASSETS } from "../game/assets";
import { STEP_MS, TILE_SIZE, UI_BOTTOM, UI_TOP } from "../game/constants";
import type { Direction } from "../game/direction";
import { tileCenter } from "../game/grid";
import { placeName } from "../game/places";
import { toast } from "../toasts";
import { AVATAR_ROWS } from "./RoomScene";
import { goTo } from "./transition";

/**
 * What the street scene needs: the place, the Player's Home Area when the place is Home,
 * and the door the Player just came out of, if any (an index into the neighbourhood's doors).
 */
export type StreetData = { place: Place; areaId?: string | null; door?: number };

const DELTAS: Record<Direction, GridTile> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** The neighbourhood a place stands in, or null when Home's Area is unknown. */
export function streetPlaceOf(place: Place, areaId: string | null | undefined): StreetPlace | null {
  if (place.kind === "home") return areaId ? { kind: "area", id: areaId } : null;
  return { kind: place.kind, id: place.id };
}

function streetName(place: StreetPlace): string {
  if (place.kind === "area") return ncrMap.areas.find((a) => a.id === place.id)?.name ?? place.id;
  if (place.kind === "hub") return placeName({ kind: "hub", id: place.id }, null);
  return ncrMap.stations.find((s) => s.id === place.id)?.name ?? place.id;
}

/** Registers the avatar's grid-step animations: one foot per step. */
function createStepAnimations(scene: Phaser.Scene): void {
  AVATAR_ROWS.forEach((dir, row) => {
    if (scene.anims.exists(`step-${dir}`)) return;
    scene.anims.create({
      key: `step-${dir}`,
      frames: [row * 3 + 1, row * 3, row * 3 + 2, row * 3].map((frame) => ({ key: ASSETS.avatar, frame })),
      frameRate: 4000 / (STEP_MS * 2),
      repeat: -1,
    });
  });
}

/**
 * A place's outdoor neighbourhood (ADR 0007): generated from the place's id, walked
 * GBA style one tile per step. Doors lead into Home, an office or the station.
 */
export class StreetScene extends Phaser.Scene {
  protected bridge!: Bridge;
  private data_!: StreetData;
  private place!: StreetPlace;
  private hood!: Neighbourhood;
  private avatar!: Phaser.GameObjects.Sprite;
  private tile: GridTile = { x: 0, y: 0 };
  private facing: Direction = "down";
  private moving = false;
  /** A panel covers the game, or the Player is on their way through a door. */
  private panelOpen = false;
  private leaving = false;
  private breath: Phaser.Tweens.Tween | null = null;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  private interactKeys!: Phaser.Input.Keyboard.Key[];

  constructor() {
    super("street");
  }

  init(data: StreetData): void {
    this.data_ = data;
  }

  create(): void {
    const place = streetPlaceOf(this.data_.place, this.data_.areaId);
    if (!place) {
      // Home without a known Area: fall back to the room itself.
      this.scene.start("home");
      return;
    }
    this.place = place;
    this.panelOpen = false;
    this.leaving = false;
    this.moving = false;
    const name = streetName(place);
    this.hood = generateNeighbourhood(place, { isHomeArea: this.data_.place.kind === "home", name });

    this.drawMap();

    const door = this.data_.door === undefined ? undefined : this.hood.doors[this.data_.door];
    this.tile = door ? doorFront(door) : this.hood.spawn;
    this.facing = "down";
    const start = tileCenter(this.tile);
    this.avatar = this.add.sprite(start.x, start.y, ASSETS.avatar, 0);
    this.avatar.setDepth(this.depthFor(this.tile.y));
    createStepAnimations(this);
    this.breath = this.tweens.add({
      targets: this.avatar,
      scaleY: 1.06,
      scaleX: 0.97,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.bridge = this.registry.get("bridge") as Bridge;
    this.bridge.emit("scene:changed", this.scene.key);
    const offs = [
      this.bridge.on("panel:closed", () => {
        this.panelOpen = false;
      }),
      this.bridge.on("panel:opened", () => {
        this.panelOpen = true;
      }),
      this.bridge.on("nav:map", () => this.leave("map")),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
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

    const cam = this.cameras.main;
    cam.startFollow(this.avatar, true);
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this),
    );

    toast(this.data_.place.kind === "home" ? `${name} · Home Area` : name, "blue", "⌖");
  }

  update(): void {
    if (this.moving || this.leaving) return;
    if (this.panelOpen) {
      this.idle();
      return;
    }
    if (this.interactKeys.some((k) => Phaser.Input.Keyboard.JustDown(k))) {
      this.interact();
      return;
    }
    if (!this.stepFromInput()) this.idle();
  }

  // ---- Map ----

  private drawMap(): void {
    const n = this.hood;
    const map = this.make.tilemap({ tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, width: n.width, height: n.height });
    const tileset = map.addTilesetImage(ASSETS.tileset, ASSETS.tileset, TILE_SIZE, TILE_SIZE, 0, 0);
    if (!tileset) throw new Error("Tileset missing");
    [n.ground, n.build, n.deco].forEach((data, depth) => {
      const layer = map.createBlankLayer(`layer-${depth}`, tileset);
      if (!layer) throw new Error("Could not create a street layer");
      layer.setDepth(depth * 2);
      for (let y = 0; y < n.height; y++)
        for (let x = 0; x < n.width; x++) {
          const id = data[y * n.width + x] ?? EMPTY;
          if (id !== EMPTY) layer.putTileAt(id, x, y);
        }
    });

    // Soft shadows to the right of each building, and a dark outline round it, so blocks read as solid.
    const shade = this.add.graphics().setDepth(1);
    const lines = this.add.graphics().setDepth(5);
    for (const b of n.buildings) {
      const x = b.x * TILE_SIZE;
      const y = b.y * TILE_SIZE;
      const w = b.w * TILE_SIZE;
      const h = b.h * TILE_SIZE;
      shade.fillStyle(0x000000, 0.22).fillRect(x + w, y + 4, 4, h - 4);
      shade.fillStyle(0x000000, 0.22).fillRect(x + 4, y + h, w, 3);
      lines.fillStyle(0x000000, 0.25).fillRect(x, y + b.roofRows * TILE_SIZE, w, 2);
      lines.lineStyle(1, 0x2a1d16, 1).strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  private isBlocked(t: GridTile): boolean {
    const n = this.hood;
    if (t.x < 0 || t.y < 0 || t.x >= n.width || t.y >= n.height) return true;
    return n.collide[t.y * n.width + t.x] !== false;
  }

  private doorAt(t: GridTile): StreetDoor | undefined {
    return this.hood.doors.find((d) => d.tile.x === t.x && d.tile.y === t.y);
  }

  private depthFor(tileY: number): number {
    return 10 + tileY / 100;
  }

  // ---- Movement ----

  private heldDirection(): Direction | null {
    const { cursors, w, a, s, d } = this.keys;
    if (cursors.up.isDown || w.isDown) return "up";
    if (cursors.down.isDown || s.isDown) return "down";
    if (cursors.left.isDown || a.isDown) return "left";
    if (cursors.right.isDown || d.isDown) return "right";
    return null;
  }

  /** Takes one step in the held direction. False when no key is held. */
  private stepFromInput(): boolean {
    const dir = this.heldDirection();
    if (!dir) return false;
    this.step(dir);
    return true;
  }

  private step(dir: Direction): void {
    this.facing = dir;
    const d = DELTAS[dir];
    const target = { x: this.tile.x + d.x, y: this.tile.y + d.y };
    const door = this.doorAt(target);
    if (door && dir === "up") {
      this.enter(door);
      return;
    }
    if (this.isBlocked(target)) {
      this.idle();
      return;
    }
    this.moving = true;
    this.tile = target;
    this.pauseBreath();
    this.avatar.anims.play(`step-${dir}`, true);
    this.avatar.setDepth(this.depthFor(target.y));
    const to = tileCenter(target);
    this.tweens.add({
      targets: this.avatar,
      x: to.x,
      y: to.y,
      duration: STEP_MS,
      ease: "Linear",
      onComplete: () => {
        this.moving = false;
        if (this.leaving || this.panelOpen || !this.stepFromInput()) this.idle();
      },
    });
  }

  private idle(): void {
    this.avatar.anims.stop();
    this.avatar.setFrame(AVATAR_ROWS.indexOf(this.facing) * 3);
    if (this.breath?.isPaused()) this.breath.resume();
  }

  private pauseBreath(): void {
    if (this.breath && !this.breath.isPaused()) {
      this.breath.pause();
      this.avatar.setScale(1);
    }
  }

  private facingTile(): GridTile {
    const d = DELTAS[this.facing];
    return { x: this.tile.x + d.x, y: this.tile.y + d.y };
  }

  private interact(): void {
    const door = this.doorAt(this.facingTile());
    if (door) this.enter(door);
  }

  // ---- Leaving ----

  private enter(door: StreetDoor): void {
    const index = this.hood.doors.indexOf(door);
    if (door.target === "home") this.leave("home");
    else if (this.data_.place.kind !== "home")
      this.leave("interior", { place: this.data_.place, door: index } satisfies StreetData);
  }

  private leave(key: string, data?: object): void {
    if (this.leaving) return;
    this.leaving = true;
    this.idle();
    goTo(this, key, data);
  }

  /**
   * Whole-number zoom that shows roughly a GBA screen or more, with the camera kept inside
   * the map and the strip under the top bar and above the tab bar allowed to show past it.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const zoom = Phaser.Math.Clamp(
      Math.floor(Math.min(this.scale.width / (TILE_SIZE * 15), free / (TILE_SIZE * 11))),
      2,
      4,
    );
    cam.setZoom(zoom);
    const w = this.hood.width * TILE_SIZE;
    const h = this.hood.height * TILE_SIZE;
    cam.setBounds(0, -UI_TOP / zoom, w, h + (UI_TOP + UI_BOTTOM) / zoom);
  }
}
