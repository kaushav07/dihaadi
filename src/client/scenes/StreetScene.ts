import Phaser from "phaser";
import { companies } from "../../shared/companies";
import { ncrMap } from "../../shared/map";
import { shopForNpc } from "../../shared/shop";
import type { Place } from "../../shared/travel";
import { brandStyle } from "../../shared/world/brands";
import { companyEmblem, outletEmblem } from "../../shared/world/emblems";
import { closedLine, isLateNight, isOpen } from "../../shared/world/hours";
import {
  doorFront,
  EMPTY,
  type GridTile,
  type Neighbourhood,
  type StreetDoor,
  type StreetNpc,
  type StreetPlace,
  type WalkMap,
} from "../../shared/world/neighbourhood";
import { npcCharacter, npcLines } from "../../shared/world/npc-lines";
import { generateStreet, type Street } from "../../shared/world/street";
import { NPC_SPRITE_COUNT, T } from "../../shared/world/tiles";
import type { ZoneLabel } from "../../shared/world/zone-map";
import type { Bridge, BridgeEvents } from "../bridge";
import { ASSETS } from "../game/assets";
import { STEP_MS, TILE_SIZE, UI_BOTTOM, UI_TOP } from "../game/constants";
import { type Direction, directionFromVelocity } from "../game/direction";
import { pixelToTile, tileCenter } from "../game/grid";
import { findPath } from "../game/pathfinding";
import { placeName } from "../game/places";
import { startShouts } from "../game/shouts";
import { worldHour } from "../game/world-hour";
import { roomZoom, streetZoom } from "../game/zoom";
import { reducedMotion } from "../juice";
import { toast } from "../toasts";
import { AVATAR_ROWS } from "./RoomScene";
import { goTo } from "./transition";

/**
 * What the street scene needs: the place, the Player's Home Area when the place is Home,
 * and the door the Player just came out of, if any (an index into the neighbourhood's doors).
 */
export type StreetData = { place: Place; areaId?: string | null; door?: number };
/** What the venue scene needs: the street outside, with `door` the street door that was used. */
export type VenueData = { street: StreetData & { door: number } };
/** What the zone scene needs: the street outside, with `door` the gate used, and the Zone's id. */
export type ZoneData = { street: StreetData & { door: number }; zone: string };

/** Milliseconds for one NPC step; people in the street amble. */
const NPC_STEP_MS = 260;
/** How far (in tiles, either axis) a wandering NPC strays from where it started. */
const WANDER_RADIUS = 3;
/** Frames per row in npcs.png: every sheet, three frames each. */
const NPC_SHEET_COLUMNS = NPC_SPRITE_COUNT * 3;

const OPPOSITE: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };

/** A person in the street, as the scene tracks them. */
type Walker = {
  npc: StreetNpc;
  sprite: Phaser.GameObjects.Sprite;
  tile: GridTile;
  /** The tile being left during a step, still occupied until the step ends. */
  from: GridTile | null;
  facing: Direction;
  nextAt: number;
  /** Which line they say next. */
  said: number;
  talking: boolean;
};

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

export function streetName(place: StreetPlace): string {
  if (place.kind === "area") return ncrMap.areas.find((a) => a.id === place.id)?.name ?? place.id;
  if (place.kind === "hub") return placeName({ kind: "hub", id: place.id }, null);
  return ncrMap.stations.find((s) => s.id === place.id)?.name ?? place.id;
}

function npcFrame(sheet: number, dir: Direction, frame: number): number {
  return AVATAR_ROWS.indexOf(dir) * NPC_SHEET_COLUMNS + sheet * 3 + frame;
}

function sameTile(a: GridTile | null, b: GridTile): boolean {
  return a !== null && a.x === b.x && a.y === b.y;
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

function createNpcAnimations(scene: Phaser.Scene, sheet: number): void {
  for (const dir of AVATAR_ROWS) {
    const key = `npc${sheet}-${dir}`;
    if (scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: [1, 0, 2, 0].map((f) => ({ key: ASSETS.npcs, frame: npcFrame(sheet, dir, f) })),
      frameRate: 4000 / (NPC_STEP_MS * 2),
      repeat: -1,
    });
  }
}

/** The neighbourhood for street data, or null when Home's Area is unknown. */
export function neighbourhoodFor(data: StreetData): { place: StreetPlace; name: string; hood: Street } | null {
  const place = streetPlaceOf(data.place, data.areaId);
  if (!place) return null;
  const name = streetName(place);
  return { place, name, hood: generateStreet(place, { isHomeArea: data.place.kind === "home", name }) };
}

/** Banners and shop boards in markets and at landmarks: cream on maroon. */
const ZONE_SIGN = { bg: "#7a1f1f", fg: "#ffe08a" };

/** Names painted over a market or landmark map (its banner, famous shops, monuments). */
export function drawZoneLabels(scene: Phaser.Scene, labels: ZoneLabel[]): void {
  for (const l of labels)
    addLabel(scene, (l.x + l.w / 2) * TILE_SIZE, (l.y + 0.5) * TILE_SIZE, l.w * TILE_SIZE - 2, l.text, ZONE_SIGN);
}

/** The words a person says: their own lines (a hawker's), or their line set's. */
export function linesOf(npc: StreetNpc): { name: string; lines: string[] } | undefined {
  if (npc.lines) return { name: npc.name ?? "", lines: npc.lines };
  return npcCharacter(npc.lineSetId);
}

/** What the Player arrived through: a door's index, for the tile in front of it, or nothing for the spawn. */
export type Arrival = { door?: number; banner: string | null };

/** The direction to step to go through a door. */
function doorStep(door: StreetDoor): Direction {
  return door.facing === "up" ? "down" : "up";
}

/** World-space text over a sign or plaque, kept crisp at the camera's zoom. */
export function addLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  maxWidth: number,
  text: string,
  style: { bg: string; fg: string },
): Phaser.GameObjects.Text {
  const label = scene.add
    .text(x, y, text, {
      fontFamily: "system-ui, sans-serif",
      fontSize: "7px",
      fontStyle: "bold",
      color: style.fg,
      backgroundColor: style.bg,
      padding: { x: 2, y: 1 },
      resolution: 4 * Math.max(1, window.devicePixelRatio || 1),
    })
    .setOrigin(0.5)
    .setDepth(6);
  if (label.width > maxWidth) label.setScale(maxWidth / label.width);
  return label;
}

/** A frame name for one tile of the tileset image, registered on first use, for drawing a tile as an image. */
export function tileFrame(scene: Phaser.Scene, id: number): string {
  const texture = scene.textures.get(ASSETS.tileset);
  const name = `tile-${id}`;
  if (!texture.has(name))
    texture.add(name, 0, (id % 4) * TILE_SIZE, Math.floor(id / 4) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  return name;
}

/**
 * A brand emblem as a sign: the 16x16 badge centred on (x, y), on two short posts when it
 * stands on a roof.
 */
export function addEmblem(scene: Phaser.Scene, x: number, y: number, frame: number, posts: boolean): void {
  if (posts) {
    scene.add
      .graphics()
      .setDepth(6)
      .fillStyle(0x2b2d42, 1)
      .fillRect(x - 5, y + 7, 2, 5)
      .fillRect(x + 3, y + 7, 2, 5);
  }
  scene.add.image(x, y, ASSETS.emblems, frame).setDepth(6.1);
}

/**
 * A place's outdoor neighbourhood (ADR 0007): generated from the place's id, walked
 * GBA style one tile per step. Doors lead into Home, an office tower, an Outlet or the
 * station. Subclasses walk other generated maps (the insides of Outlets and offices).
 */
export class StreetScene extends Phaser.Scene {
  protected bridge!: Bridge;
  protected data_!: StreetData;
  protected hood!: WalkMap;
  private outlets: Neighbourhood["outlets"] = [];
  /** The street's market banner and shop boards. */
  private labels: ZoneLabel[] = [];
  /** The hour on the World Clock when the Player arrived; shops open and shut by it. */
  protected hour = 12;
  protected avatar!: Phaser.GameObjects.Sprite;
  private tile: GridTile = { x: 0, y: 0 };
  private facing: Direction = "down";
  private moving = false;
  /** The tile being left during a step. */
  private fromTile: GridTile | null = null;
  /** A panel covers the game. */
  private panelOpen = false;
  /** The dialogue box is up; nobody moves. */
  private dialogueOpen = false;
  /** Ignore E/Space until then, so the key that closed the box does not reopen it. */
  private talkCooldownUntil = 0;
  private talkingTo: Walker | null = null;
  /** On the way through a door. */
  private leaving = false;
  private walkers: Walker[] = [];
  /** Remaining tiles of a click/tap-to-move route, and what to do at the end of it. */
  private route: GridTile[] = [];
  private onArrive: (() => void) | null = null;
  /** Doorways stay clear of wandering people. */
  private doorFronts = new Set<number>();
  private breath: Phaser.Tweens.Tween | null = null;
  /** The overlay layer, so a parked auto can be lifted off it when it drives away. */
  private decoLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  /** The front tile of each parked auto; an auto's index here is its driver's number. */
  private autos: GridTile[] = [];
  /** The auto the Player is talking to, if any. */
  private hailed: number | null = null;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  private interactKeys!: Phaser.Input.Keyboard.Key[];

  constructor(key = "street") {
    super(key);
  }

  init(data: StreetData): void {
    this.data_ = data;
  }

  /**
   * Builds the map to walk (setting `hood`) and says where the Player arrives, or returns
   * null to bail out (the scene has started another).
   */
  protected buildMap(): Arrival | null {
    const found = neighbourhoodFor(this.data_);
    if (!found) {
      // Home without a known Area: fall back to the room itself.
      this.scene.start("home");
      return null;
    }
    this.hood = found.hood;
    this.outlets = found.hood.outlets;
    this.labels = found.hood.labels;
    const door = this.data_.door;
    // The place-name banner is for arriving, not for stepping back out of a building here.
    const banner =
      door !== undefined ? null : this.data_.place.kind === "home" ? `${found.name} · Home Area` : found.name;
    return { ...(door === undefined ? {} : { door }), banner };
  }

  /** Names on the shopfronts, in each brand's colours, with the brand's emblem on the roof. */
  protected drawLabels(): void {
    const place = this.data_.place;
    const hubId = place.kind === "hub" ? place.id : null;
    drawZoneLabels(this, this.labels);
    for (const door of this.hood.doors) {
      if (door.target === "zone") {
        // The Zone's name over its gate in the bottom wall.
        const at = tileCenter(door.tile);
        addLabel(this, at.x, at.y - 2, 3 * TILE_SIZE - 2, door.label, ZONE_SIGN);
        continue;
      }
      if (door.target !== "outlet" && door.target !== "interior") continue;
      const outlet = door.outlet === undefined ? undefined : this.outlets[door.outlet];
      if (door.target === "interior" && door.label.includes(" Tower ")) continue;
      const b = this.hood.buildings.find(
        (bb) => door.tile.x >= bb.x && door.tile.x < bb.x + bb.w && door.tile.y === bb.y + bb.h - 1,
      );
      if (!b) continue;
      const style = outlet ? brandStyle(outlet.name, outlet.kind) : { bg: "#2b2d42", fg: "#f4f1de" };
      const y = (b.y + b.roofRows) * TILE_SIZE + 4;
      const cx = (b.x + b.w / 2) * TILE_SIZE;
      addLabel(this, cx, y, b.w * TILE_SIZE - 2, door.label, style);
      const company =
        door.target === "interior"
          ? companies.find((c) => c.name === door.label && c.officeHubId === hubId)
          : undefined;
      const frame = outlet ? outletEmblem(outlet.name, outlet.kind) : companyEmblem(company?.id);
      if (frame === undefined) continue;
      // On the roof, just above the name; on a building with no roof showing, on the wall above it.
      const ey = b.roofRows > 0 ? (b.y + b.roofRows) * TILE_SIZE - 10 : y - 12;
      addEmblem(this, cx, ey, frame, b.roofRows > 0);
      // A shut Outlet has its shutter down.
      if (outlet && !isOpen(outlet.kind, this.hour)) {
        const at = tileCenter(door.tile);
        this.add.image(at.x, at.y, ASSETS.tileset, tileFrame(this, T.shutter)).setDepth(5.5);
      }
    }
  }

  /** Whatever shows round the map when the screen is bigger than it. Streets show the plain void. */
  protected drawBackdrop(): void {}

  /** Rooms zoom in to fill the screen; streets keep a GBA-sized view and scroll. */
  protected fitsWholeMap(): boolean {
    return false;
  }

  create(): void {
    this.hour = worldHour();
    const arrival = this.buildMap();
    if (!arrival) return;
    this.panelOpen = false;
    this.dialogueOpen = false;
    this.talkingTo = null;
    this.leaving = false;
    this.moving = false;
    this.fromTile = null;
    this.route = [];
    this.onArrive = null;

    this.drawBackdrop();
    this.drawMap();
    this.drawLabels();
    this.doorFronts = new Set(this.hood.doors.map((d) => this.key(doorFront(d))));
    this.autos = this.findAutos();
    this.hailed = null;

    const door = arrival.door === undefined ? undefined : this.hood.doors[arrival.door];
    this.tile = door ? doorFront(door) : this.hood.spawn;
    this.facing = door?.facing === "up" ? "up" : "down";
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

    this.spawnWalkers();
    this.drawNight();
    startShouts(this, this.peopleNow());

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
      this.bridge.on("dialogue:closed", () => this.onDialogueClosed()),
      this.bridge.on("ride:started", (ride) => this.rideOff(ride)),
      this.bridge.on("eat:start", (meal) => this.eatHere(meal.emoji)),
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

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this),
    );

    const cam = this.cameras.main;
    cam.startFollow(this.avatar, true);
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this),
    );

    if (arrival.banner) toast(arrival.banner, "blue", "⌖");
  }

  update(time: number): void {
    this.updateWalkers(time);
    if (this.moving || this.leaving) return;
    const pressed = this.interactKeys.some((k) => Phaser.Input.Keyboard.JustDown(k));
    if (this.panelOpen || this.dialogueOpen) {
      this.idle();
      return;
    }
    if (pressed && time >= this.talkCooldownUntil) {
      this.cancelRoute();
      this.interact();
      return;
    }
    this.continueWalking();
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
      if (data === n.deco) this.decoLayer = layer;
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

  private key(t: GridTile): number {
    return t.y * this.hood.width + t.x;
  }

  /** Solid ground: walls, trees, parked autos, the map edge. People are checked separately. */
  private isBlocked(t: GridTile): boolean {
    const n = this.hood;
    if (t.x < 0 || t.y < 0 || t.x >= n.width || t.y >= n.height) return true;
    return n.collide[this.key(t)] !== false;
  }

  private walkerAt(t: GridTile): Walker | undefined {
    return this.walkers.find((w) => sameTile(w.tile, t) || sameTile(w.from, t));
  }

  private playerAt(t: GridTile): boolean {
    return sameTile(this.tile, t) || sameTile(this.fromTile, t);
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

  /** Takes one step in the held direction (dropping any tapped route). False when no key is held. */
  private stepFromInput(): boolean {
    const dir = this.heldDirection();
    if (!dir) return false;
    this.cancelRoute();
    this.step(dir);
    return true;
  }

  /** After a step, or each idle frame: keys first, then the tapped route, else stand. */
  private continueWalking(): void {
    if (this.leaving || this.panelOpen || this.dialogueOpen) {
      this.cancelRoute();
      this.idle();
      return;
    }
    if (this.stepFromInput()) return;
    if (this.route.length > 0) {
      this.followRoute();
      return;
    }
    this.idle();
    this.finishRoute();
  }

  private step(dir: Direction): void {
    this.facing = dir;
    const d = DELTAS[dir];
    const target = { x: this.tile.x + d.x, y: this.tile.y + d.y };
    const door = this.doorAt(target);
    if (door && dir === doorStep(door)) {
      this.enter(door);
      return;
    }
    if (this.isBlocked(target) || this.walkerAt(target)) {
      this.idle();
      return;
    }
    this.moving = true;
    this.fromTile = this.tile;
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
        this.fromTile = null;
        this.continueWalking();
      },
    });
  }

  /**
   * Walks the Player through a door that is not a way out (a fare gate): from its front, over the
   * door tile, to the tile beyond, then calls `then`. Input waits until they are through.
   */
  protected passThrough(door: StreetDoor, then?: () => void): void {
    const dir = doorStep(door);
    const d = DELTAS[dir];
    const beyond = { x: door.tile.x + d.x, y: door.tile.y + d.y };
    this.cancelRoute();
    this.facing = dir;
    this.moving = true;
    this.fromTile = this.tile;
    this.pauseBreath();
    this.avatar.anims.play(`step-${dir}`, true);
    const over = tileCenter(door.tile);
    const to = tileCenter(beyond);
    this.tweens.chain({
      targets: this.avatar,
      tweens: [
        { x: over.x, y: over.y, duration: STEP_MS * 1.4, ease: "Linear" },
        { x: to.x, y: to.y, duration: STEP_MS * 1.4, ease: "Linear" },
      ],
      onComplete: () => {
        this.tile = beyond;
        this.fromTile = null;
        this.moving = false;
        this.avatar.setDepth(this.depthFor(beyond.y));
        this.idle();
        then?.();
      },
    });
  }

  /** Where the Player stands. */
  protected playerTile(): GridTile {
    return this.tile;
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

  /** E/Space: talk to whoever is in front, go through a door, or read a sign. */
  private interact(): void {
    const ahead = this.facingTile();
    const walker = this.walkerAt(ahead);
    if (walker) {
      this.talkTo(walker);
      return;
    }
    const door = this.doorAt(ahead);
    if (door) {
      this.enter(door);
      return;
    }
    // Staff behind a counter: talk across it.
    if (this.isBlocked(ahead)) {
      const d = DELTAS[this.facing];
      const across = this.walkerAt({ x: ahead.x + d.x, y: ahead.y + d.y });
      if (across && !across.npc.wander) {
        this.talkTo(across);
        return;
      }
    }
    const auto = this.autoAt(ahead);
    if (auto !== -1) {
      this.hail(auto);
      return;
    }
    const sign = this.hood.signs.find((s) => sameTile(s.tile, ahead));
    if (sign) {
      this.say("", [sign.text]);
      return;
    }
    if (!this.isBlocked(ahead)) return;
    if (this.hood.deco[this.key(ahead)] === T.houseDoor) {
      const lines = npcLines.lockedDoor;
      this.say("", [lines[Math.floor(Math.random() * lines.length)] ?? ""]);
    }
  }

  // ---- Click/tap to move ----

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.panelOpen || this.dialogueOpen || this.leaving) return;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    let target = pixelToTile(world.x, world.y);
    // Staff behind a counter: walk up to the counter in front of them instead.
    const staff = this.walkerAt(target);
    const below = { x: target.x, y: target.y + 1 };
    if (staff && !staff.npc.wander && this.isBlocked(below) && !this.walkerAt(below)) target = below;
    const door = this.doorAt(target);
    let goal = target;
    let arrive: (() => void) | null = null;
    if (door) {
      // Walk to the doorstep, then step through the door.
      goal = doorFront(door);
      arrive = () => this.step(doorStep(door));
    } else if (this.walkerAt(target) || this.isBlocked(target)) {
      // Someone, a sign or a shop: stop beside it, face it and use it.
      arrive = () => this.faceAndInteract(target);
    }
    const path = findPath(
      {
        width: this.hood.width,
        height: this.hood.height,
        isBlocked: (x, y) => this.isBlocked({ x, y }) || this.walkerAt({ x, y }) !== undefined,
      },
      this.tile,
      goal,
    );
    if (!path) return;
    this.route = path;
    this.onArrive = arrive;
    if (!this.moving && path.length === 0) this.finishRoute();
  }

  private followRoute(): void {
    const next = this.route.shift() as GridTile;
    if (this.walkerAt(next)) {
      // Someone stepped into the way; stop rather than walk through them.
      this.cancelRoute();
      this.idle();
      return;
    }
    this.step(directionFromVelocity(next.x - this.tile.x, next.y - this.tile.y, this.facing));
  }

  private cancelRoute(): void {
    this.route = [];
    this.onArrive = null;
  }

  private finishRoute(): void {
    const done = this.onArrive;
    this.cancelRoute();
    done?.();
  }

  private faceAndInteract(t: GridTile): void {
    const dx = t.x - this.tile.x;
    const dy = t.y - this.tile.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    this.facing = directionFromVelocity(dx, dy, this.facing);
    this.idle();
    this.interact();
  }

  // ---- People ----

  /**
   * Who is out at this hour. Late at night the street empties: the shopkeepers and guards stay,
   * and about one passer-by in three.
   */
  protected peopleNow(): StreetNpc[] {
    if (!isLateNight(this.hour)) return this.hood.npcs;
    return this.hood.npcs.filter((npc, i) => !npc.wander || i % 3 === 0);
  }

  /** After dark, a blue wash over the street. */
  protected drawNight(): void {
    if (!isLateNight(this.hour)) return;
    const pad = 64 * TILE_SIZE;
    this.add
      .graphics()
      .setDepth(40)
      .fillStyle(0x0a1040, 0.5)
      .fillRect(-pad, -pad, this.hood.width * TILE_SIZE + pad * 2, this.hood.height * TILE_SIZE + pad * 2);
  }

  private spawnWalkers(): void {
    this.walkers = this.peopleNow().map((npc) => {
      createNpcAnimations(this, npc.sprite);
      const at = tileCenter(npc.tile);
      const facing: Direction = npc.facing ?? "down";
      // Seated people sit a little lower, into the chair.
      if (npc.seated) at.y += 2;
      const sprite = this.add.sprite(at.x, at.y, ASSETS.npcs, npcFrame(npc.sprite, facing, 0));
      sprite.setDepth(this.depthFor(npc.tile.y));
      const lines = linesOf(npc)?.lines.length ?? 1;
      return {
        npc,
        sprite,
        tile: { ...npc.tile },
        from: null,
        facing,
        nextAt: 500 + Math.random() * 2500,
        said: Math.floor(Math.random() * lines),
        talking: false,
      };
    });
  }

  /** Wanderers take a step now and then; shopkeepers and guards just look around. */
  private updateWalkers(time: number): void {
    // Everyone holds still while someone is talking, GBA style.
    if (this.dialogueOpen) return;
    for (const w of this.walkers) {
      if (w.from || w.talking || time < w.nextAt) continue;
      w.nextAt = time + 900 + Math.random() * 2200;
      // People at a desk or in a queue keep looking where they were looking.
      if (w.npc.facing) {
        if (w.facing !== w.npc.facing) {
          w.facing = w.npc.facing;
          w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
        }
        continue;
      }
      const dir = AVATAR_ROWS[Math.floor(Math.random() * 4)] as Direction;
      if (!w.npc.wander || Math.random() < 0.3) {
        w.facing = dir;
        w.sprite.setFrame(npcFrame(w.npc.sprite, dir, 0));
        continue;
      }
      const d = DELTAS[dir];
      const target = { x: w.tile.x + d.x, y: w.tile.y + d.y };
      const home = w.npc.tile;
      const strays = Math.max(Math.abs(target.x - home.x), Math.abs(target.y - home.y)) > WANDER_RADIUS;
      if (
        strays ||
        this.isBlocked(target) ||
        this.walkerAt(target) ||
        this.playerAt(target) ||
        this.doorFronts.has(this.key(target))
      ) {
        continue;
      }
      this.walkerStep(w, dir, target);
    }
  }

  private walkerStep(w: Walker, dir: Direction, target: GridTile): void {
    w.facing = dir;
    w.from = w.tile;
    w.tile = target;
    w.sprite.anims.play(`npc${w.npc.sprite}-${dir}`, true);
    w.sprite.setDepth(this.depthFor(target.y));
    const to = tileCenter(target);
    this.tweens.add({
      targets: w.sprite,
      x: to.x,
      y: to.y,
      duration: NPC_STEP_MS,
      ease: "Linear",
      onComplete: () => {
        w.from = null;
        w.sprite.anims.stop();
        w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
      },
    });
  }

  private talkTo(w: Walker): void {
    const character = linesOf(w.npc);
    if (!character) return;
    const shop = this.shopOf(w.npc);
    if (shop) {
      this.serve(w, shop, character);
      return;
    }
    w.talking = true;
    if (!w.from) {
      w.facing = OPPOSITE[this.facing];
      w.sprite.anims.stop();
      w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
    }
    const line = character.lines[w.said % character.lines.length] ?? "";
    w.said++;
    this.talkingTo = w;
    this.say(character.name, [line]);
  }

  /** The shop someone keeps, if they sell anything (a booth, a kirana, a hawker). Rooms add their counters. */
  protected shopOf(npc: StreetNpc): string | null {
    return shopForNpc(npc);
  }

  /** Someone who sells: they turn to the Player and the UI opens their counter, greeting with their line. */
  private serve(w: Walker, shop: string, character: { name: string; lines: string[] }): void {
    w.talking = true;
    if (!w.from) {
      w.facing = OPPOSITE[this.facing];
      w.sprite.anims.stop();
      w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
    }
    const greeting = character.lines[w.said % character.lines.length] ?? "";
    w.said++;
    this.talkingTo = w;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("shop:open", { shop, name: character.name, greeting });
  }

  /** Eating or drinking: the food in hand over the avatar, a few bites, and the street waits. */
  private eatHere(emoji: string): void {
    if (!this.avatar) return;
    this.dialogueOpen = true;
    this.facing = "down";
    this.idle();
    const food = this.add
      .text(this.avatar.x + 5, this.avatar.y - 2, emoji, { fontSize: "10px" })
      .setOrigin(0.5)
      .setDepth(this.avatar.depth + 0.5)
      .setResolution(4);
    const done = () => {
      food.destroy();
      this.dialogueOpen = false;
    };
    if (reducedMotion()) {
      this.time.delayedCall(900, done);
      return;
    }
    this.tweens.add({ targets: food, y: food.y - 4, duration: 220, yoyo: true, repeat: 3, ease: "Sine.easeInOut" });
    for (let bite = 0; bite < 3; bite++) {
      this.time.delayedCall(300 + bite * 450, () => {
        const crumb = this.add
          .text(this.avatar.x + 8, this.avatar.y - 10, "nom", { fontSize: "6px", color: "#fff8e6" })
          .setOrigin(0.5)
          .setDepth(this.avatar.depth + 1)
          .setResolution(4);
        this.tweens.add({ targets: crumb, y: crumb.y - 8, alpha: 0, duration: 500, onComplete: () => crumb.destroy() });
      });
    }
    this.time.delayedCall(1900, done);
  }

  protected say(name: string, lines: string[]): void {
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("dialogue:open", { name, lines });
  }

  private onDialogueClosed(): void {
    this.dialogueOpen = false;
    this.hailed = null;
    this.talkCooldownUntil = this.time.now + 250;
    if (this.talkingTo) {
      this.talkingTo.talking = false;
      this.talkingTo.nextAt = this.time.now + 1500;
      this.talkingTo = null;
    }
  }

  // ---- Autos ----

  /** Parked autos are two overlay tiles, front on the left. */
  private findAutos(): GridTile[] {
    const out: GridTile[] = [];
    this.hood.deco.forEach((id, i) => {
      if (id === T.autoFront) out.push({ x: i % this.hood.width, y: Math.floor(i / this.hood.width) });
    });
    return out;
  }

  /** The driver's number of the auto on this tile, or -1. */
  private autoAt(t: GridTile): number {
    return this.autos.findIndex((a) => a.y === t.y && (a.x === t.x || a.x + 1 === t.x));
  }

  /** "Bhaiya, chaloge?" The UI does the talking and the haggling. */
  private hail(driver: number): void {
    this.hailed = driver;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("auto:hail", { driver });
  }

  /**
   * The fare is paid: the Player gets in, the auto bumps off down the road with a honk, and the
   * wipe opens on the destination's street. A Ubar booked on the phone pops up beside the Player first.
   */
  private rideOff(ride: BridgeEvents["ride:started"]): void {
    if (this.leaving) return;
    this.leaving = true;
    this.cancelRoute();
    this.idle();
    const arrive = () => goTo(this, "street", { place: ride.to, areaId: ride.areaId } satisfies StreetData);
    toast(ride.mode === "ubar" ? "Your Ubar is here. Driver: 4.9★ (self-rated)" : "Peeeee! Peep-peep!", "gold", "📯");
    const parked = this.hailed === null ? undefined : this.autos[this.hailed];
    if (reducedMotion() || this.fitsWholeMap()) {
      arrive();
      return;
    }
    const at = parked ? tileCenter(parked) : { x: this.avatar.x - TILE_SIZE / 2, y: this.avatar.y };
    const auto = this.add.container(at.x, at.y).setDepth(30);
    auto.add([
      this.add.image(0, 0, ASSETS.tileset, tileFrame(this, T.autoFront)),
      this.add.image(TILE_SIZE, 0, ASSETS.tileset, tileFrame(this, T.autoBack)),
    ]);
    if (parked) {
      this.decoLayer?.removeTileAt(parked.x, parked.y);
      this.decoLayer?.removeTileAt(parked.x + 1, parked.y);
    } else {
      auto.setScale(0.2);
      this.tweens.add({ targets: auto, scale: 1, duration: 260, ease: "Back.easeOut" });
    }
    // The Player climbs in.
    this.pauseBreath();
    this.tweens.add({
      targets: this.avatar,
      x: at.x + TILE_SIZE / 2,
      y: at.y - 2,
      alpha: 0,
      duration: 320,
      delay: 260,
      ease: "Quad.easeIn",
    });
    this.cameras.main.startFollow(auto, true, 0.1, 0.1);
    // Bumps on the road, and puffs of smoke from the back.
    this.tweens.add({ targets: auto, y: at.y - 1.5, duration: 90, yoyo: true, repeat: -1, delay: 600 });
    this.time.addEvent({
      delay: 140,
      repeat: 12,
      startAt: -560,
      callback: () => {
        const puff = this.add.circle(auto.x + TILE_SIZE + 6, auto.y + 4, 2.5, 0xdcd6c8, 0.8).setDepth(29);
        this.tweens.add({ targets: puff, x: puff.x + 6, y: puff.y - 6, scale: 2.4, alpha: 0, duration: 600 });
      },
    });
    this.tweens.add({
      targets: auto,
      x: at.x - TILE_SIZE * 16,
      duration: 1500,
      delay: 650,
      ease: "Quad.easeIn",
      onComplete: arrive,
    });
  }

  // ---- Leaving ----

  protected enter(door: StreetDoor): void {
    const index = this.hood.doors.indexOf(door);
    const outlet = door.outlet === undefined ? undefined : this.outlets[door.outlet];
    if (door.target === "outlet" && outlet && !isOpen(outlet.kind, this.hour)) {
      this.cancelRoute();
      this.say(outlet.name, [closedLine(outlet.kind, this.hour, Math.random())]);
      return;
    }
    if (door.target === "home") this.leave("home");
    else if (door.target === "outlet" || door.target === "interior")
      this.leave("venue", { street: { ...this.data_, door: index } } satisfies VenueData);
    else if (door.target === "zone" && door.zone)
      this.leave("zone", { street: { ...this.data_, door: index }, zone: door.zone } satisfies ZoneData);
    else if (door.target === "station" && this.data_.place.kind === "station")
      this.leave("station", { stationId: this.data_.place.id });
    else if (door.target === "station" && this.data_.place.kind !== "home")
      this.leave("interior", { place: this.data_.place, door: index } satisfies StreetData);
  }

  protected leave(key: string, data?: object): void {
    if (this.leaving) return;
    this.leaving = true;
    this.idle();
    goTo(this, key, data);
  }

  /**
   * Streets: a whole-number zoom that shows roughly a GBA screen or more. Rooms: the zoom that
   * fits the whole room between the top bar and the tab bar. Either way the camera stays inside
   * the map, the strip under the top bar and above the tab bar allowed to show past it, and a
   * map smaller than the screen sits in the middle of the play area.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const zoom = this.fitsWholeMap()
      ? roomZoom(this.scale.width, free, this.hood.width, this.hood.height)
      : streetZoom(this.scale.width, free);
    cam.setZoom(zoom);
    const w = this.hood.width * TILE_SIZE;
    const h = this.hood.height * TILE_SIZE;
    const viewW = this.scale.width / zoom;
    const viewH = free / zoom;
    const bw = Math.max(w, viewW);
    const bh = Math.max(h, viewH);
    cam.setBounds((w - bw) / 2, (h - bh) / 2 - UI_TOP / zoom, bw, bh + (UI_TOP + UI_BOTTOM) / zoom);
  }
}
