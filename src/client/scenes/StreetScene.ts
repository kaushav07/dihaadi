import Phaser from "phaser";
import type { Livery } from "../../shared/bus";
import { MS_PER_GAME_MINUTE, realToGame } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { ncrMap } from "../../shared/map";
import { streetLocationId } from "../../shared/presence/street";
import { questGiversAt } from "../../shared/quests/engine";
import { dressIndoors, dressStreet, dressZone, isPuddle } from "../../shared/seasons/dressing";
import { BARAAT_DANCE } from "../../shared/seasons/events";
import { SEASON_INFO } from "../../shared/seasons/season";
import type { WorldDay } from "../../shared/seasons/today";
import { WEATHER_INFO } from "../../shared/seasons/weather";
import { shopForNpc } from "../../shared/shop";
import { friendsHere } from "../../shared/social/friends";
import { streetFriends } from "../../shared/social/office";
import { type Place, placeFromKey, streetKey } from "../../shared/travel";
import { type AnimalAct, actLine, animalOf, isCreature, namedFor } from "../../shared/world/animals";
import { brandStyle } from "../../shared/world/brands";
import { bumpLinesFor, clearDoorways, keepOutTiles, resolveBump, stepOff, stepToward } from "../../shared/world/crowd";
import { companyEmblem, outletEmblem } from "../../shared/world/emblems";
import { placeFriends, placeGivers } from "../../shared/world/givers";
import { closedLine, isLateNight, isOpen } from "../../shared/world/hours";
import {
  doorFront,
  EMPTY,
  type GridTile,
  type Neighbourhood,
  type StreetDoor,
  type StreetNpc,
  type StreetPlace,
  themeOf,
  type WalkMap,
} from "../../shared/world/neighbourhood";
import { npcCharacter, npcLines } from "../../shared/world/npc-lines";
import { generateStreet, type Street } from "../../shared/world/street";
import { NPC_SPRITE_COUNT, OVERHEAD_TILES, T } from "../../shared/world/tiles";
import { isSpotTile, type TransportSpot, transportSpotsFor } from "../../shared/world/transport-spots";
import type { ZoneLabel } from "../../shared/world/zone-map";
import { setSoundPlace, sfx } from "../audio";
import { type Spot, streetSpot } from "../audio/ambience";
import { arriveBy, type Bridge, type BridgeEvents, onTheWayLine } from "../bridge";
import { ASSETS } from "../game/assets";
import { STEP_MS, TILE_SIZE, UI_BOTTOM, UI_TOP } from "../game/constants";
import { type Direction, directionFromVelocity } from "../game/direction";
import { pixelToTile, tileCenter } from "../game/grid";
import { findPath } from "../game/pathfinding";
import { placeName } from "../game/places";
import { speechBubble, startShouts } from "../game/shouts";
import { registerSign } from "../game/signs";
import { StreetPresence } from "../game/street-presence";
import { walkArrivalDoor, walkRefusal } from "../game/walk";
import { dayHere } from "../game/world-day";
import { worldHour } from "../game/world-hour";
import { coverZoom, streetZoom } from "../game/zoom";
import { reducedMotion } from "../juice";
import { travelTo } from "../net/api";
import { joinStreetEvent, petAnimalMood } from "../net/economy";
import { toast } from "../toasts";
import { questStatus } from "../ui/quests/store";
import { AVATAR_ROWS } from "./RoomScene";
import { animateDecor, decorMotion, drawSeasonFx, holiColours, tileFrame } from "./season-fx";
import { goTo } from "./transition";

/**
 * What the street scene needs: the place, the Player's Home Area when the place is Home,
 * and the door the Player just came out of, if any (an index into the neighbourhood's doors).
 */
/** What the street shouts as each kind of ride pulls away. */
const RIDE_TOASTS: Record<BridgeEvents["ride:started"]["mode"], string> = {
  auto: "Peeeee! Peep-peep!",
  ubar: "Your Ubar is here. Driver: 4.9★ (self-rated)",
  bus: "Conductor: 'Aage badho, aage! Peeche jagah hai!'",
  erickshaw: "Chaar sawari poori. Chalo! (Paanchvi bhi baith gayi.)",
  drive: "Kick! Vroom. Helmet? Dekha jayega.",
};

const BUS_TILES: Record<Livery, [number, number]> = {
  "red-ac": [T.busRedAcFront, T.busRedAcBack],
  "orange-ac": [T.busOrangeAcFront, T.busOrangeAcBack],
  "green-cng": [T.busGreenCngFront, T.busGreenCngBack],
  "red-cng": [T.busRedCngFront, T.busRedCngBack],
};

/** The two tiles (front, back) of what the Player rides off in. */
function rideTiles(ride: BridgeEvents["ride:started"]): [number, number] {
  if (ride.mode === "bus") return BUS_TILES[ride.livery ?? "red-ac"];
  if (ride.mode === "erickshaw") return [T.eRickshaw, T.eRickshawBack];
  if (ride.mode === "drive") return ride.vehicle === "car" ? [T.carFront, T.carBack] : [T.scooterFront, T.scooterBack];
  return [T.autoFront, T.autoBack];
}

/**
 * What the street scene needs. `walkedFrom` is the street key the Player walked in from (through
 * a street exit): they arrive at this street's exit back there, with the place's banner.
 */
export type StreetData = { place: Place; areaId?: string | null; door?: number; walkedFrom?: string };
/** What the venue scene needs: the street outside, with `door` the street door that was used. */
export type VenueData = { street: StreetData & { door: number } };
/**
 * What the zone scene needs: the street outside, with `door` the gate used, and the Zone's id.
 * `inner` is the Zone's own door to come out in front of (back from a mall shop or the cinema).
 */
export type ZoneData = { street: StreetData & { door: number }; zone: string; inner?: number };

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
  /** Where they belong: a guard's post, a cow's patch of road. Wanderers stray round it. */
  home: GridTile;
  /** Lying down (a sitting cow, a sleeping dog): they do not turn round or wander. */
  lying: boolean;
  /** Steps left following the Player (a stray dog that was fed), or 0. */
  following: number;
  /** Steps left running away from the Player (shooed), or 0. */
  fleeing: number;
  /** A pet's owner, whom it walks behind. */
  owner: Walker | null;
};

const DELTAS: Record<Direction, GridTile> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** The neighbourhood a place stands in, or null when Home's Area is unknown. */
/** How much of the season a scene shows (see `StreetScene.dressing`). */
export type Dressing = "street" | "zone" | "indoors";

export function streetPlaceOf(place: Place, areaId: string | null | undefined): StreetPlace | null {
  if (place.kind === "home") return areaId ? { kind: "area", id: areaId } : null;
  return { kind: place.kind, id: place.id };
}

export function streetName(place: StreetPlace): string {
  if (place.kind === "area") return ncrMap.areas.find((a) => a.id === place.id)?.name ?? place.id;
  if (place.kind === "hub") return placeName({ kind: "hub", id: place.id }, null);
  return ncrMap.stations.find((s) => s.id === place.id)?.name ?? place.id;
}

/** A frame of an NPC sheet: which person, facing which way, which step. */
export function npcFrame(sheet: number, dir: Direction, frame: number): number {
  return AVATAR_ROWS.indexOf(dir) * NPC_SHEET_COLUMNS + sheet * 3 + frame;
}

function add(t: GridTile, d: GridTile): GridTile {
  return { x: t.x + d.x, y: t.y + d.y };
}

/** Animals shuffle aside or let the Player by; they do not swap places with people. */
function isAnimal(npc: StreetNpc): boolean {
  return isCreature(npc);
}

/** Cows take their time. */
const COW_STEP_MS = 650;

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

/** Direction boards at street exits: white on Delhi road-sign green. */
const WALK_SIGN = { bg: "#0b7a4b", fg: "#f4f1de" };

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

/** The direction to step to go through a door: away from its front. */
function doorStep(door: StreetDoor): Direction {
  if (door.facing === "left") return "right";
  if (door.facing === "right") return "left";
  return door.facing === "up" ? "down" : "up";
}

/** Which way the Player faces arriving through a door: the way its front is, into the room or street. */
function doorFacing(door: StreetDoor | undefined): Direction {
  return door?.facing ?? "down";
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
  registerSign(scene, label);
  return label;
}

/**
 * A brand emblem as a sign: the 16x16 badge centred on (x, y), on two short posts when it
 * stands on a roof.
 */
export function addEmblem(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: number,
  posts: boolean,
): Phaser.GameObjects.Image {
  if (posts) {
    scene.add
      .graphics()
      .setDepth(6)
      .fillStyle(0x2b2d42, 1)
      .fillRect(x - 5, y + 7, 2, 5)
      .fillRect(x + 3, y + 7, 2, 5);
  }
  const emblem = scene.add.image(x, y, ASSETS.emblems, frame).setDepth(6.1);
  registerSign(scene, emblem);
  return emblem;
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
  protected facing: Direction = "down";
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
  /** Someone tapped to talk to: they wait, facing the Player, until the Player arrives or goes elsewhere. */
  private waitingFor: Walker | null = null;
  /** Doors, gates and the tiles in front of them: nobody idles there. */
  private keepOut = new Set<number>();
  /** When someone last grumbled at being pushed past, so it stays occasional. */
  private grumbledAt = 0;
  /** A stray already tagged along this visit (it happens once, it is not a parade). */
  private taggedAlong = false;
  /** The animal whose menu is open. */
  private petting: Walker | null = null;
  /** A tap that only turned the Player toward someone does not push them; holding on does, after this. */
  private pushAfter = 0;
  /** The "!" over each side quest giver. */
  private questMarks = new Map<Walker, Phaser.GameObjects.Text>();
  private breath: Phaser.Tweens.Tween | null = null;
  /** The overlay layer, so a parked auto can be lifted off it when it drives away. */
  private decoLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  /** The front tile of each parked auto; an auto's index here is its driver's number. */
  private autos: GridTile[] = [];
  /** The auto the Player is talking to, if any. */
  private hailed: number | null = null;
  /** The season, weather, festivals and event out here today; null indoors. */
  protected day: WorldDay | null = null;
  /** Talked to the baraat: the Player joins the dance when the dialogue closes. */
  private joinBaraat = false;
  private keys!: {
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
  };
  private interactKeys!: Phaser.Input.Keyboard.Key[];
  /** Other Players out here, live; null indoors. */
  private streetPresence: StreetPresence | null = null;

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
    // Walked in from next door: in through the exit that leads back there.
    const walked = this.data_.walkedFrom ? walkArrivalDoor(found.hood.doors, this.data_.walkedFrom) : null;
    const door = walked ?? this.data_.door;
    const name = this.data_.place.kind === "home" ? `${found.name} · Home Area` : found.name;
    // The place-name banner is for arriving, not for stepping back out of a building here.
    const banner = door !== undefined && walked === null ? null : name;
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
      if (door.target === "walk") {
        // "← Defence Colony" on a green board over the exit; a side wall's board sits just
        // inside, so it does not hang off the edge of the map.
        const front = doorFront(door);
        const side = front.x !== door.tile.x;
        const at = tileCenter(side ? { x: door.tile.x + (front.x - door.tile.x) * 2.5, y: door.tile.y } : door.tile);
        addLabel(this, at.x, at.y - (side ? TILE_SIZE / 2 + 2 : 2), 5 * TILE_SIZE - 2, door.label, WALK_SIGN);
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

  /**
   * The street place (and Zone) the Player is out in, for side quests: their givers stand here and
   * arriving counts toward "go to" objectives. Null indoors.
   */
  protected worldPlace(): { place: StreetPlace; zone: string | null } | null {
    const place = streetPlaceOf(this.data_.place, this.data_.areaId);
    return place ? { place, zone: null } : null;
  }

  /**
   * The presence location of this street or open-air Zone, where other Players show up walking;
   * null indoors (shops, stations and venues have their own rooms or none).
   */
  protected streetPresenceId(): string | null {
    if (this.dressing() === "indoors") return null;
    const where = this.worldPlace();
    return where ? streetLocationId(where.place, where.zone) : null;
  }

  /** Something in the room used by facing it (an office's punch machine); true when it was used. */
  protected useTile(_tile: GridTile): boolean {
    return false;
  }

  /** Whatever shows round the map when the screen is bigger than it. Streets show the plain void. */
  protected drawBackdrop(): void {}

  /**
   * How the season shows here: a street gets everything (hawkers, the event, decorations,
   * weather); a market or landmark Zone gets the weather overlay and lighter decorations;
   * indoors gets festival lights along the walls and no weather.
   */
  protected dressing(): Dressing {
    return "street";
  }

  /** What the place sounds like: a quiet residential street or a busy office or station one. */
  protected soundSpot(): Spot {
    const outside = streetPlaceOf(this.data_.place, this.data_.areaId);
    return streetSpot(themeOf(outside?.kind ?? "area"));
  }

  /** Rooms zoom in to fill the screen; streets keep a GBA-sized view and scroll. */
  protected fitsWholeMap(): boolean {
    return false;
  }

  create(): void {
    // The scene object is reused: last visit's connection is gone with its shutdown.
    this.streetPresence = null;
    this.hour = worldHour();
    const arrival = this.buildMap();
    if (!arrival) return;
    this.joinBaraat = false;
    const dressing = this.dressing();
    const outside = dressing === "indoors" ? null : streetPlaceOf(this.data_.place, this.data_.areaId);
    const placeKey = outside ? `${outside.kind}:${outside.id}` : null;
    this.day = placeKey ? dayHere(placeKey) : null;
    if (this.day && placeKey && dressing === "street") this.hood = dressStreet(this.hood, this.day, placeKey);
    if (this.day && placeKey && dressing === "zone") {
      // The street's event stays in the street.
      this.day = { ...this.day, event: null };
      this.hood = dressZone(this.hood, this.day, placeKey);
    }
    if (dressing === "indoors") this.hood = dressIndoors(this.hood, dayHere(null));
    setSoundPlace(this.soundSpot(), placeKey);
    this.panelOpen = false;
    this.dialogueOpen = false;
    this.talkingTo = null;
    this.leaving = false;
    this.moving = false;
    this.fromTile = null;
    this.route = [];
    this.onArrive = null;
    this.taggedAlong = false;
    this.petting = null;

    this.drawBackdrop();
    this.drawMap();
    this.drawLabels();
    this.hood = { ...this.hood, npcs: clearDoorways(this.hood) };
    this.keepOut = keepOutTiles(this.hood);
    this.autos = this.findAutos();
    this.hailed = null;

    const door = arrival.door === undefined ? undefined : this.hood.doors[arrival.door];
    this.tile = door ? doorFront(door) : this.hood.spawn;
    const where = this.worldPlace();
    const today = this.day ?? dayHere(null);
    const festivals = today.festivals.map((f) => f.festival.id);
    if (where)
      this.hood = placeGivers(
        this.hood,
        questGiversAt(where.place, where.zone, this.hour, festivals, today.day.month),
        this.tile,
      );
    if (where && where.zone === null) this.hood = placeFriends(this.hood, this.friendsNow(where.place), this.tile);
    this.facing = doorFacing(door);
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

    const presenceId = this.streetPresenceId();
    this.streetPresence = presenceId
      ? new StreetPresence(this, presenceId, (y) => this.depthFor(Math.floor(y / TILE_SIZE)))
      : null;

    this.spawnWalkers();
    this.drawAdda();
    this.drawNight();
    if (this.day) {
      drawSeasonFx(this, this.day, this.hood.width * TILE_SIZE, this.hood.height * TILE_SIZE, this.avatar);
      if (this.day.festivals.some((f) => f.festival.id === "holi"))
        holiColours(
          this.walkers.filter((w) => !isCreature(w.npc)).map((w) => w.sprite),
          this.hood.width,
        );
    }
    startShouts(this, this.peopleNow());

    this.bridge = this.registry.get("bridge") as Bridge;
    this.bridge.emit("scene:changed", this.scene.key);
    if (where) this.bridge.emit("world:entered", where);
    this.drawQuestMarks();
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
      this.bridge.on("eat:start", (meal) => (meal.show ? this.watchHere(meal.emoji) : this.eatHere(meal.emoji))),
      this.bridge.on("animal:chose", ({ act }) => this.doToAnimal(act)),
      this.bridge.on("quests:changed", () => this.refreshQuestMarks()),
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
    if (arrival.banner && this.day && dressing === "street") this.announceDay(this.day);
  }

  /** Arriving in a street: a festival greeting, the event going on, and the weather if it matters. */
  private announceDay(day: WorldDay): void {
    const festival = day.festivals[0]?.festival;
    if (festival) toast(festival.greeting, "gold", festival.emoji);
    if (day.event) toast(day.event.announce, "blue", day.event.emoji);
    else if (day.waterlogged)
      toast("Sadak pe paani bhar gaya hai. Chhap-chhap karke chalo, autos mehenge hain.", "blue", "🌊");
    else if (day.weather === "fog")
      toast("Ghana kohra. Metro thodi dheere chal rahi hai, chai thodi zyada.", "blue", "🌫️");
    else if (!festival && day.weather === "heat")
      toast(`${SEASON_INFO.summer.blurb} (${WEATHER_INFO.heat.name})`, "gold", WEATHER_INFO.heat.emoji);
  }

  update(time: number, delta = 16): void {
    this.streetPresence?.update(delta, this.avatar.x, this.avatar.y, this.facing);
    this.updateWalkers(time);
    for (const [w, mark] of this.questMarks) mark.setPosition(w.sprite.x, w.sprite.y - 9);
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

  /** Swaps a tile on the overlay (furniture) layer once the map is drawn, keeping it solid. */
  protected setDecoTile(x: number, y: number, id: number): void {
    this.decoLayer?.putTileAt(id, x, y);
    this.hood.collide[y * this.hood.width + x] = true;
  }

  private drawMap(): void {
    const n = this.hood;
    const map = this.make.tilemap({ tileWidth: TILE_SIZE, tileHeight: TILE_SIZE, width: n.width, height: n.height });
    const tileset = map.addTilesetImage(ASSETS.tileset, ASSETS.tileset, TILE_SIZE, TILE_SIZE, 0, 0);
    if (!tileset) throw new Error("Tileset missing");
    const moving: { id: number; x: number; y: number }[] = [];
    // Wires and the viaduct's deck hang overhead: their own layer, above the Player and the NPCs
    // (depthFor: 10 plus a hundredth a row) and below name tags (11) and speech bubbles.
    const overhead = map.createBlankLayer("layer-overhead", tileset);
    if (!overhead) throw new Error("Could not create a street layer");
    overhead.setDepth(10.99);
    [n.ground, n.build, n.deco].forEach((data, depth) => {
      const layer = map.createBlankLayer(`layer-${depth}`, tileset);
      if (!layer) throw new Error("Could not create a street layer");
      layer.setDepth(depth * 2);
      if (data === n.deco) this.decoLayer = layer;
      for (let y = 0; y < n.height; y++)
        for (let x = 0; x < n.width; x++) {
          const id = data[y * n.width + x] ?? EMPTY;
          if (id === EMPTY) continue;
          // Kites and festival lights are drawn as images instead, so they can bob and twinkle.
          if (data === n.deco && decorMotion(id)) moving.push({ id, x, y });
          else if (data === n.deco && OVERHEAD_TILES.has(id)) overhead.putTileAt(id, x, y);
          else layer.putTileAt(id, x, y);
        }
    });
    animateDecor(this, moving, (id) => tileFrame(this, id), ASSETS.tileset, TILE_SIZE, 4);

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
    // Pigeons that flew off are not in anyone's way until they land.
    return this.walkers.find((w) => w.sprite.visible && (sameTile(w.tile, t) || sameTile(w.from, t)));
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

  /** One step: "moved" (or through a door), "blocked" by a wall, or "wait" for someone mid-step. */
  private step(dir: Direction): "moved" | "blocked" | "wait" {
    const turning = this.facing !== dir;
    this.facing = dir;
    const d = DELTAS[dir];
    const target = { x: this.tile.x + d.x, y: this.tile.y + d.y };
    const door = this.doorAt(target);
    if (door && dir === doorStep(door)) {
      this.enter(door);
      return "moved";
    }
    if (this.isBlocked(target)) {
      this.idle();
      return "blocked";
    }
    const inWay = this.walkerAt(target);
    // Turning toward someone only faces them (to talk); holding on into them makes them move.
    if (inWay && turning) this.pushAfter = this.time.now + 220;
    if (inWay && (this.time.now < this.pushAfter || !this.makeWay(inWay, d))) {
      this.idle();
      return "wait";
    }
    this.moving = true;
    this.fromTile = this.tile;
    this.tile = target;
    sfx("step");
    this.pauseBreath();
    this.avatar.anims.play(`step-${dir}`, true);
    this.avatar.setDepth(this.depthFor(target.y));
    const to = tileCenter(target);
    // Splashing through a puddle is slower going.
    const splash = isPuddle(this.hood, target);
    this.tweens.add({
      targets: this.avatar,
      x: to.x,
      y: to.y,
      duration: splash ? STEP_MS * 1.6 : STEP_MS,
      ease: "Linear",
      onComplete: () => {
        const left = this.fromTile;
        this.moving = false;
        this.fromTile = null;
        if (left) this.trailPlayer(left);
        this.continueWalking();
      },
    });
    return "moved";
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
      const animal = animalOf(walker.npc);
      if (animal) this.offerAnimal(walker, animal);
      else this.talkTo(walker);
      return;
    }
    const door = this.doorAt(ahead);
    if (door) {
      this.enter(door);
      return;
    }
    if (this.useTile(ahead)) {
      this.idle();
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
    const spot = this.spotAt(ahead);
    if (spot) {
      this.useSpot(spot);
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
    // Someone mid-step is going to where they are stepping: walk up to that.
    const tapped = this.walkerAt(target);
    if (tapped) target = { ...tapped.tile };
    // Staff behind a counter: walk up to the counter in front of them instead.
    const staff = this.walkerAt(target);
    const below = { x: target.x, y: target.y + 1 };
    let counter: Walker | undefined;
    if (staff && !staff.npc.wander && this.isBlocked(below) && !this.walkerAt(below)) {
      target = below;
      counter = staff;
    }
    const door = this.doorAt(target);
    let goal = target;
    let arrive: (() => void) | null = null;
    if (door) {
      // Walk to the doorstep, then step through the door.
      goal = doorFront(door);
      arrive = () => this.step(doorStep(door));
    } else if (this.walkerAt(target) || this.isBlocked(target)) {
      // Someone, a sign or a shop: stop beside it, face it and use it.
      arrive = () => this.faceAndInteract(target, counter);
    }
    const path = findPath(
      {
        width: this.hood.width,
        height: this.hood.height,
        // People make way (see makeWay), so only the one being walked up to counts as in the way.
        isBlocked: (x, y) =>
          this.isBlocked({ x, y }) || (x === target.x && y === target.y && this.walkerAt(target) !== undefined),
      },
      this.tile,
      goal,
    );
    if (!path) return;
    this.route = path;
    this.onArrive = arrive;
    // Whoever was tapped holds still for the Player, so a wanderer is still there on arrival.
    this.waitingFor = tapped && !door ? tapped : null;
    if (!this.moving && path.length === 0) this.finishRoute();
  }

  private followRoute(): void {
    const next = this.route[0] as GridTile;
    // Someone in the way steps aside or swaps places (see makeWay), so the route goes on;
    // someone mid-step is waited for, and a wall that appeared (an auto parked) ends it.
    const result = this.step(directionFromVelocity(next.x - this.tile.x, next.y - this.tile.y, this.facing));
    if (result === "moved") this.route.shift();
    else if (result === "blocked") this.cancelRoute();
  }

  private cancelRoute(): void {
    this.route = [];
    this.onArrive = null;
    this.waitingFor = null;
  }

  private finishRoute(): void {
    const done = this.onArrive;
    this.cancelRoute();
    done?.();
  }

  /**
   * Face the tile walked up to and use it. `staff` is who stands behind that counter: the path may
   * end beside the counter rather than in front of it, so talk to them directly, not to the sign.
   */
  private faceAndInteract(t: GridTile, staff?: Walker): void {
    const dx = t.x - this.tile.x;
    const dy = t.y - this.tile.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    this.facing = directionFromVelocity(dx, dy, this.facing);
    this.idle();
    if (staff && this.walkers.includes(staff)) this.talkTo(staff);
    else this.interact();
  }

  // ---- People ----

  /**
   * Who is out at this hour. Late at night the street empties: the shopkeepers and guards stay,
   * and about one passer-by in three.
   */
  protected peopleNow(): StreetNpc[] {
    if (!isLateNight(this.hour)) return this.hood.npcs;
    return this.hood.npcs.filter((npc, i) => !npc.wander || i % 3 === 0 || isCreature(npc));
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
    const byNpc = new Map<StreetNpc, Walker>();
    this.walkers = this.peopleNow().map((npc) => {
      createNpcAnimations(this, npc.sprite);
      const at = tileCenter(npc.tile);
      const facing: Direction = npc.facing ?? (npc.pose ? "left" : "down");
      // Seated people sit a little lower, into the chair.
      if (npc.seated) at.y += 2;
      const sprite = this.add.sprite(at.x, at.y, ASSETS.npcs, npcFrame(npc.sprite, facing, 0));
      sprite.setDepth(this.depthFor(npc.tile.y));
      const lines = linesOf(npc)?.lines.length ?? 1;
      const w: Walker = {
        npc,
        sprite,
        tile: { ...npc.tile },
        from: null,
        facing,
        nextAt: 500 + Math.random() * 2500,
        said: Math.floor(Math.random() * lines),
        talking: false,
        home: { ...npc.tile },
        lying: false,
        following: 0,
        fleeing: 0,
        owner: null,
      };
      if (npc.pose) this.lieDown(w);
      byNpc.set(npc, w);
      return w;
    });
    for (const w of this.walkers)
      if (w.npc.owner !== undefined) {
        const owner = this.hood.npcs[w.npc.owner];
        w.owner = (owner && byNpc.get(owner)) ?? null;
      }
  }

  /** A cow settles down in the road; a dog curls up asleep, now and then a "z". */
  private lieDown(w: Walker): void {
    w.lying = true;
    const at = tileCenter(w.tile);
    w.sprite.setPosition(at.x, at.y + 3).setScale(1, 0.8);
    if (w.npc.pose !== "sleep") return;
    this.time.addEvent({
      delay: 2400 + Math.random() * 800,
      loop: true,
      callback: () => {
        if (!w.lying || !w.sprite.visible) return;
        const z = this.add
          .text(w.sprite.x + 4, w.sprite.y - 6, "z", {
            fontFamily: "system-ui",
            fontSize: "7px",
            color: "#e8f1ff",
            resolution: 4,
          })
          .setDepth(29);
        this.tweens.add({
          targets: z,
          x: z.x + 4,
          y: z.y - 8,
          alpha: 0,
          duration: 1600,
          onComplete: () => z.destroy(),
        });
      },
    });
  }

  /** Up on its feet: a cow shooed off the road, a dog woken by a biscuit. */
  private getUp(w: Walker): void {
    if (!w.lying) return;
    w.lying = false;
    const at = tileCenter(w.tile);
    w.sprite.setPosition(at.x, at.y).setScale(1);
  }

  /** Where someone may stand: open ground, nobody there, not a doorway. */
  private canStand(t: GridTile): boolean {
    return !this.isBlocked(t) && !this.walkerAt(t) && !this.playerAt(t) && !this.keepOut.has(this.key(t));
  }

  /**
   * Someone is in the Player's way: they step aside, swap places, or let the Player squeeze
   * past (Delhi crowd style). False only while they are mid-step; the Player tries again.
   */
  private makeWay(w: Walker, dir: GridTile): boolean {
    const bump = resolveBump(
      this.tile,
      dir,
      { tile: w.tile, busy: w.from !== null || w.talking, seated: w.npc.seated === true, animal: isAnimal(w.npc) },
      (t) => this.canStand(t),
      Math.random() < 0.5,
    );
    if (bump.kind === "wait") return false;
    if (bump.kind === "sidestep") {
      const d = { x: bump.to.x - w.tile.x, y: bump.to.y - w.tile.y };
      this.walkerStep(w, directionFromVelocity(d.x, d.y, w.facing), bump.to);
    } else if (bump.kind === "swap") {
      this.walkerStep(w, directionFromVelocity(-dir.x, -dir.y, w.facing), { ...this.tile });
    }
    w.nextAt = this.time.now + 1200;
    this.grumble(w);
    return true;
  }

  /** Now and then whoever got pushed past says so. */
  private grumble(w: Walker): void {
    if (isAnimal(w.npc) || this.time.now - this.grumbledAt < 2500 || Math.random() < 0.5) return;
    this.grumbledAt = this.time.now;
    const lines = bumpLinesFor(w.npc.lineSetId);
    speechBubble(this, tileCenter(w.tile), lines[Math.floor(Math.random() * lines.length)] ?? "", 1600);
  }

  /**
   * Wanderers take a step now and then; shopkeepers and guards just look around. Anyone on a
   * doorway steps off it, and anyone pushed off their spot (a guard, someone in a queue) goes back.
   */
  private updateWalkers(time: number): void {
    // Everyone holds still while someone is talking, GBA style.
    if (this.dialogueOpen) return;
    for (const w of this.walkers) {
      if (w.from || w.talking) continue;
      if (w === this.waitingFor && w.fleeing === 0 && !w.lying) {
        this.faceThePlayer(w);
        continue;
      }
      if (time < w.nextAt) continue;
      w.nextAt = time + 900 + Math.random() * 2200;
      const can = (t: GridTile) => this.canStand(t);
      if (this.keepOut.has(this.key(w.tile))) {
        const off = stepOff(w.tile, can);
        if (off) this.walkerStep(w, directionFromVelocity(off.x, off.y, w.facing), add(w.tile, off));
        w.nextAt = time + 300;
        continue;
      }
      if (w.lying) continue;
      if (w.fleeing > 0) {
        this.flee(w);
        w.nextAt = time + (animalOf(w.npc) === "cow" ? 700 : 250);
        continue;
      }
      if (w.following > 0) continue;
      if (w.owner) {
        this.heel(w);
        w.nextAt = time + 400;
        continue;
      }
      const home = w.home;
      if (!w.npc.wander && !sameTile(w.tile, home)) {
        const back = stepToward(w.tile, home, can);
        if (back) this.walkerStep(w, directionFromVelocity(back.x, back.y, w.facing), add(w.tile, back));
        w.nextAt = time + 600 + Math.random() * 600;
        continue;
      }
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
      const target = add(w.tile, DELTAS[dir]);
      const strays = Math.max(Math.abs(target.x - home.x), Math.abs(target.y - home.y)) > WANDER_RADIUS;
      if (strays || !this.canStand(target)) continue;
      this.walkerStep(w, dir, target);
    }
  }

  /** Someone waiting to be talked to turns toward the Player as they come up. */
  private faceThePlayer(w: Walker): void {
    const dir = directionFromVelocity(this.tile.x - w.tile.x, this.tile.y - w.tile.y, w.facing);
    if (w.facing === dir) return;
    w.facing = dir;
    w.sprite.setFrame(npcFrame(w.npc.sprite, dir, 0));
  }

  /** A pet keeps a step behind its owner. */
  private heel(w: Walker): void {
    const owner = w.owner;
    if (!owner) return;
    const target = owner.from ?? owner.tile;
    const gap = Math.abs(target.x - w.tile.x) + Math.abs(target.y - w.tile.y);
    if (gap <= 1 && !owner.from) return;
    const s = stepToward(
      w.tile,
      target,
      (t) => this.canStand(t) || (sameTile(owner.from, t) && !sameTile(owner.tile, t)),
    );
    if (s) this.walkerStep(w, directionFromVelocity(s.x, s.y, w.facing), add(w.tile, s));
  }

  /** One step away from the Player; at the end, wherever they got to is their new spot. */
  private flee(w: Walker): void {
    w.fleeing--;
    const away = { x: Math.sign(w.tile.x - this.tile.x), y: Math.sign(w.tile.y - this.tile.y) };
    const tries = [
      { x: away.x, y: 0 },
      { x: 0, y: away.y },
      { x: away.y, y: away.x },
      { x: -away.y, y: -away.x },
    ].filter((d) => d.x !== 0 || d.y !== 0);
    const d = tries.find((dd) => this.canStand(add(w.tile, dd)));
    if (d) this.walkerStep(w, directionFromVelocity(d.x, d.y, w.facing), add(w.tile, d));
    if (w.fleeing === 0) w.home = { ...w.tile };
  }

  /** Followers trail the Player: into the tile the Player just left, or toward them. */
  private trailPlayer(left: GridTile): void {
    for (const w of this.walkers) {
      if (w.following <= 0 || w.from || w.talking) continue;
      w.following--;
      const gap = Math.abs(left.x - w.tile.x) + Math.abs(left.y - w.tile.y);
      const s =
        gap === 1 && this.canStand(left)
          ? { x: left.x - w.tile.x, y: left.y - w.tile.y }
          : stepToward(w.tile, this.tile, (t) => this.canStand(t));
      if (s) this.walkerStep(w, directionFromVelocity(s.x, s.y, w.facing), add(w.tile, s));
      if (w.following === 0) w.home = { ...w.tile };
    }
    // Now and then a stray dog takes a liking to the Player and tags along.
    if (this.taggedAlong) return;
    const dog = this.walkers.find(
      (w) =>
        animalOf(w.npc) === "dog" &&
        !w.lying &&
        !w.owner &&
        w.following === 0 &&
        Math.abs(w.tile.x - this.tile.x) + Math.abs(w.tile.y - this.tile.y) === 1,
    );
    if (!dog || Math.random() > 0.2) return;
    this.taggedAlong = true;
    dog.following = 14;
    speechBubble(this, tileCenter(dog.tile), "Bhow! (Main bhi chalunga.)", 1800);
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
      duration: animalOf(w.npc) === "cow" ? COW_STEP_MS : NPC_STEP_MS,
      ease: "Linear",
      onComplete: () => {
        w.from = null;
        w.sprite.anims.stop();
        w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
      },
    });
  }

  private talkTo(w: Walker): void {
    if (w.npc.quest) {
      this.offerQuest(w, w.npc.quest);
      return;
    }
    if (w.npc.friend) {
      this.meetFriend(w, w.npc.friend);
      return;
    }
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
    // On a festival, every other word from a passer-by is about it.
    const festive = w.npc.event || w.npc.name ? [] : (this.day?.festivals ?? []).flatMap((f) => f.festival.lines);
    const line =
      festive.length > 0 && w.said % 2 === 0
        ? (festive[(w.said / 2) % festive.length] ?? "")
        : (character.lines[w.said % character.lines.length] ?? "");
    w.said++;
    this.talkingTo = w;
    if (w.npc.event === "baraat") {
      this.joinBaraat = true;
      this.say(character.name, [line, "Aao, naacho! Baraat mein sab apne hain."]);
      return;
    }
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

  /**
   * A show (a movie, a game zone): the lights go down over the whole screen, a caption says
   * what is on, and they come back up. The street waits.
   */
  private watchHere(emoji: string): void {
    this.dialogueOpen = true;
    this.idle();
    const { width, height } = this.scale;
    const dark = this.add.rectangle(0, 0, width, height, 0x000000, 1).setOrigin(0).setScrollFactor(0).setDepth(1e6);
    const caption = this.add
      .text(width / 2, height / 2, `${emoji}\nShow chal raha hai...\nInterval mein samosa: ₹250`, {
        fontSize: "8px",
        color: "#fff8e6",
        align: "center",
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1e6 + 1)
      .setResolution(4);
    const done = () => {
      dark.destroy();
      caption.destroy();
      this.dialogueOpen = false;
    };
    if (reducedMotion()) {
      this.time.delayedCall(1500, done);
      return;
    }
    dark.setAlpha(0);
    caption.setAlpha(0);
    this.tweens.add({ targets: [dark, caption], alpha: { from: 0, to: 0.9 }, duration: 400 });
    this.tweens.add({ targets: [dark, caption], alpha: 0, delay: 2200, duration: 500, onComplete: done });
  }

  protected say(name: string, lines: string[]): void {
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("dialogue:open", { name, lines });
  }

  private onDialogueClosed(): void {
    this.dialogueOpen = false;
    if (this.joinBaraat) {
      this.joinBaraat = false;
      this.time.delayedCall(0, () => this.danceWithBaraat());
    }
    this.hailed = null;
    if (this.petting) {
      this.petting.talking = false;
      this.petting = null;
    }
    this.talkCooldownUntil = this.time.now + 250;
    if (this.talkingTo) {
      this.talkingTo.talking = false;
      this.talkingTo.nextAt = this.time.now + 1500;
      this.talkingTo = null;
    }
  }

  /**
   * Joining the baraat: a little dance on the spot (a few hops, music notes), then a good mood
   * for a few World Clock hours. The street waits while the Player dances.
   */
  private danceWithBaraat(): void {
    this.dialogueOpen = true;
    this.idle();
    const done = () => {
      this.dialogueOpen = false;
      const line = BARAAT_DANCE.lines[Math.floor(Math.random() * BARAAT_DANCE.lines.length)] ?? "";
      // The mood is the server's: it checks a baraat is really on here and counts one dance a day.
      void joinStreetEvent("baraat").then((r) =>
        toast(r.ok ? `${line} Mood: ekdum mast!` : `${line} (Aaj ka naach ho gaya, mood pehle se set.)`, "gold", "💃"),
      );
    };
    if (reducedMotion()) {
      this.time.delayedCall(600, done);
      return;
    }
    const y = this.avatar.y;
    this.tweens.add({ targets: this.avatar, y: y - 4, duration: 160, yoyo: true, repeat: 5, ease: "Sine.easeOut" });
    const order: Direction[] = ["left", "down", "right", "up", "down"];
    order.forEach((dir, i) => {
      this.time.delayedCall(i * 330, () => this.avatar.setFrame(AVATAR_ROWS.indexOf(dir) * 3));
    });
    for (let i = 0; i < 4; i++)
      this.time.delayedCall(i * 400, () => {
        const note = this.add
          .text(this.avatar.x + (i % 2 ? 6 : -6), this.avatar.y - 10, i % 2 ? "♪" : "♫", {
            fontSize: "8px",
            color: "#ffd166",
          })
          .setOrigin(0.5)
          .setDepth(this.avatar.depth + 1)
          .setResolution(4);
        this.tweens.add({ targets: note, y: note.y - 10, alpha: 0, duration: 700, onComplete: () => note.destroy() });
      });
    this.time.delayedCall(2000, () => {
      this.avatar.y = y;
      done();
    });
  }

  // ---- Side quests ----

  /** A giver turns to the Player and the UI opens their quest; the street waits for `dialogue:closed`. */
  private offerQuest(w: Walker, questId: string): void {
    w.talking = true;
    if (!w.from) {
      w.facing = OPPOSITE[this.facing];
      w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
    }
    this.talkingTo = w;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("quest:talk", { questId });
  }

  // ---- Friends ----

  /**
   * A plastic chair and a stool of chai beside each friend in the street (tiles 416-417), on open
   * tiles nobody stands on. Just for looks: the Player can step over them.
   */
  private drawAdda(): void {
    const tex = this.textures.get(ASSETS.tileset);
    const frameOf = (id: number) => {
      const name = `tile-${id}`;
      if (!tex.has(name)) tex.add(name, 0, (id % 4) * TILE_SIZE, Math.floor(id / 4) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      return name;
    };
    const n = this.hood;
    const taken = new Set(n.npcs.map((p) => p.tile.y * n.width + p.tile.x));
    const free = (x: number, y: number) =>
      x > 0 && x < n.width - 1 && !n.collide[y * n.width + x] && !taken.has(y * n.width + x);
    for (const npc of n.npcs) {
      if (!npc.friend) continue;
      const { x, y } = npc.tile;
      for (const [dx, id] of [
        [-1, T.addaChair],
        [1, T.addaStool],
      ] as const) {
        if (!free(x + dx, y)) continue;
        taken.add(y * n.width + x + dx);
        const at = tileCenter({ x: x + dx, y });
        this.add.image(at.x, at.y, ASSETS.tileset, frameOf(id)).setDepth(4);
      }
    }
  }

  /** The recurring friends who are in this street at this hour. */
  private friendsNow(place: { kind: "area" | "hub" | "station"; id: string }) {
    const t = realToGame(Date.now());
    const key = `${place.kind}:${place.id}`;
    // The office buddy is inside at the office's chai point, not out here.
    return streetFriends(
      friendsHere({ place: key, homeAreaId: this.data_.areaId ?? "", hour: this.hour, weekday: t.weekday }),
      key,
    ).map((f) => ({ friendId: f.id, name: f.name, sprite: f.sprite }));
  }

  /** A friend turns to the Player and the UI opens what they can do together; the street waits. */
  private meetFriend(w: Walker, friendId: string): void {
    w.talking = true;
    if (!w.from) {
      w.facing = OPPOSITE[this.facing];
      w.sprite.setFrame(npcFrame(w.npc.sprite, w.facing, 0));
    }
    this.talkingTo = w;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("friend:talk", { friendId });
  }

  /** A bouncing "!" over each giver with a quest for today, "…" once taken on; none when done. */
  private drawQuestMarks(): void {
    this.questMarks.clear();
    for (const w of this.walkers) {
      if (!w.npc.quest) continue;
      const mark = this.add
        .text(w.sprite.x, w.sprite.y - 9, "!", {
          fontFamily: "system-ui, sans-serif",
          fontSize: "11px",
          fontStyle: "900",
          color: "#1a1238",
          backgroundColor: "#ffd23f",
          padding: { x: 3, y: 0 },
          resolution: 4 * Math.max(1, window.devicePixelRatio || 1),
        })
        .setOrigin(0.5, 1)
        .setDepth(31);
      this.tweens.add({ targets: mark, scaleY: 1.15, duration: 380, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.questMarks.set(w, mark);
    }
    this.refreshQuestMarks();
  }

  private refreshQuestMarks(): void {
    for (const [w, mark] of this.questMarks) {
      const status = questStatus(w.npc.quest ?? "");
      mark.setVisible(status !== "done");
      mark.setText(status === "accepted" ? "…" : "!");
    }
  }

  // ---- Animals ----

  /** Walking up to an animal: the UI offers what to do (pet, feed, shoo, a photo). */
  private offerAnimal(w: Walker, animal: NonNullable<ReturnType<typeof animalOf>>): void {
    w.talking = true;
    this.petting = w;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("animal:menu", { animal, name: linesOf(w.npc)?.name ?? animal });
  }

  /** The Player picked what to do with the animal in front of them. */
  private doToAnimal(act: AnimalAct): void {
    const w = this.petting;
    const animal = w && animalOf(w.npc);
    if (!w || !animal) return;
    const at = tileCenter(w.tile);
    if (act === "pet" || act === "feed") speechBubble(this, at, act === "feed" ? "😋" : "❤", 1400);
    if (act === "feed" && animal === "dog") {
      this.getUp(w);
      w.owner = null;
      w.following = 40;
    }
    if (act === "shoo") {
      if (animal === "pigeon") this.scatterPigeons();
      else {
        this.getUp(w);
        w.fleeing = animal === "cow" ? 3 : 5;
      }
    }
    if (act === "photo") this.cameras.main.flash(180, 255, 255, 255);
    else this.bridge.emit("world:act", { act, animal });
    if (act === "pet" || act === "feed") {
      // The mood is the server's: a small lift, once per animal per game day. Which one of its kind
      // in this street names the animal.
      const n = this.walkers.filter((x) => animalOf(x.npc) === animal).indexOf(w);
      void petAnimalMood(animal, act, Math.max(0, n)).then((r) => {
        const delta = r.ok ? (r.view.animal as { delta?: number } | undefined)?.delta : undefined;
        if (delta) toast(`Mood +${delta}`, "gold", act === "feed" ? "😋" : "❤");
      });
    }
    // The line promises no number: the toast says what the mood really did.
    const line = namedFor(actLine(animal, act, Math.random() * 10), linesOf(w.npc)?.name).replace(
      /\s*Mood \+\d\.?$/,
      "",
    );
    // The menu closed into this line; the street moves again when it is read.
    this.talkingTo = w;
    this.petting = null;
    this.say(linesOf(w.npc)?.name ?? "", [line]);
  }

  /** Every pigeon near the Player takes off, and lands back a while later. */
  private scatterPigeons(): void {
    for (const p of this.walkers) {
      if (animalOf(p.npc) !== "pigeon" || p.from) continue;
      if (Math.abs(p.tile.x - this.tile.x) + Math.abs(p.tile.y - this.tile.y) > 5) continue;
      const { x, y } = p.sprite;
      p.talking = true;
      this.tweens.add({
        targets: p.sprite,
        x: x + (Math.random() - 0.5) * 60,
        y: y - 50 - Math.random() * 30,
        alpha: 0,
        duration: 700 + Math.random() * 300,
        ease: "Quad.easeOut",
        onComplete: () => {
          p.sprite.setVisible(false);
          this.time.delayedCall(6000 + Math.random() * 4000, () => {
            p.sprite.setPosition(x, y).setAlpha(0).setVisible(true);
            this.tweens.add({ targets: p.sprite, alpha: 1, duration: 500 });
            p.talking = false;
          });
        },
      });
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

  /** A convoy or a festival closure holds the traffic: no auto goes anywhere for now. */
  private trafficHeld(): boolean {
    return this.day?.event?.holdsTraffic === true || this.hood.npcs.some((n) => n.event === "road-closed");
  }

  /** The transport spot on this tile that works here: a bus stop with routes, a station's e-rickshaws, a pump. */
  private spotAt(t: GridTile): TransportSpot | null {
    const tile = this.hood.deco[this.key(t)];
    if (tile === undefined) return null;
    const place = streetPlaceOf(this.data_.place, this.data_.areaId);
    if (!place) return null;
    for (const spot of transportSpotsFor(place)) if (isSpotTile(spot, tile)) return spot;
    return null;
  }

  /** The UI sells the ticket or the fuel; the street holds still meanwhile. */
  private useSpot(spot: TransportSpot): void {
    this.hailed = null;
    this.dialogueOpen = true;
    this.idle();
    this.bridge.emit("transport:spot", { spot });
  }

  /** "Bhaiya, chaloge?" The UI does the talking and the haggling. */
  private hail(driver: number): void {
    if (this.trafficHeld()) {
      this.say("Auto Wale Bhaiya", [
        "Abhi kahin nahi ja sakte, sadak band hai. Thodi der mein aana, chai pee lo tab tak.",
      ]);
      return;
    }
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
    const go = () => goTo(this, "street", { place: ride.to, areaId: ride.areaId } satisfies StreetData);
    // The server keeps the Player on the road until the trip's arrival time; opening the street
    // sooner shows a place where buying or stamping still answers "in transit".
    const arrive = () => {
      const wait = (ride.arriveBy ?? 0) - Date.now();
      if (wait <= 0) {
        go();
        return;
      }
      toast(onTheWayLine(wait, MS_PER_GAME_MINUTE), "gold", "🛣️");
      this.time.delayedCall(wait, go);
    };
    toast(RIDE_TOASTS[ride.mode], "gold", "📯");
    const parked = ride.mode !== "auto" || this.hailed === null ? undefined : this.autos[this.hailed];
    if (reducedMotion() || this.fitsWholeMap()) {
      arrive();
      return;
    }
    const at = parked ? tileCenter(parked) : { x: this.avatar.x - TILE_SIZE / 2, y: this.avatar.y };
    const auto = this.add.container(at.x, at.y).setDepth(30);
    const [front, back] = rideTiles(ride);
    auto.add([
      this.add.image(0, 0, ASSETS.tileset, tileFrame(this, front)),
      this.add.image(TILE_SIZE, 0, ASSETS.tileset, tileFrame(this, back)),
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
    else if (door.target === "walk" && door.walk) this.walkNextDoor(door);
    else if (door.target === "station" && this.data_.place.kind === "station")
      this.leave("station", { stationId: this.data_.place.id });
    else if (door.target === "station" && this.data_.place.kind !== "home")
      this.leave("interior", { place: this.data_.place, door: index } satisfies StreetData);
  }

  /**
   * Out through a street exit to the place next door: the server starts the walk (free, a few
   * World Clock minutes), the Player walks off through the gap, and the next street opens at its
   * exit back here once the walk is done. A refusal is read off the signpost.
   */
  private walkNextDoor(door: StreetDoor): void {
    if (this.leaving || !door.walk) return;
    this.leaving = true;
    this.cancelRoute();
    this.idle();
    const from = streetKey(this.data_.place, this.data_.areaId ?? "");
    const to = placeFromKey(door.walk);
    if (!to) {
      this.leaving = false;
      return;
    }
    void travelTo(to, "walk").then((r) => {
      if (!r.ok) {
        this.leaving = false;
        this.say("Signpost", [walkRefusal(r.error)]);
        return;
      }
      const name = door.label.replace(/^\S+ /, "");
      const next: StreetData = { place: r.place, areaId: this.data_.areaId ?? null, walkedFrom: from };
      const wait = arriveBy(r) - Date.now();
      toast(`Paidal chale ${name} ki taraf · ~${r.minutes ?? Math.round(wait / MS_PER_GAME_MINUTE)} min`, "gold", "🚶");
      const go = () => goTo(this, "street", next);
      // The server has the Player on the road until the walk's arrival time.
      const arrive = () => {
        const left = arriveBy(r) - Date.now();
        if (left <= 0) go();
        else this.time.delayedCall(left, go);
      };
      if (reducedMotion()) {
        arrive();
        return;
      }
      // Step into the gap and fade out down the road.
      const dir = doorStep(door);
      const d = DELTAS[dir];
      const out = tileCenter({ x: door.tile.x + d.x, y: door.tile.y + d.y });
      this.pauseBreath();
      this.avatar.anims.play(`step-${dir}`, true);
      this.tweens.add({
        targets: this.avatar,
        x: out.x,
        y: out.y,
        alpha: 0,
        duration: STEP_MS * 3,
        ease: "Linear",
        onComplete: () => {
          this.avatar.anims.stop();
          arrive();
        },
      });
    });
  }

  protected leave(key: string, data?: object): void {
    if (this.leaving) return;
    this.leaving = true;
    this.idle();
    if (key !== "map") sfx("door");
    goTo(this, key, data);
  }

  /**
   * Streets: a whole-number zoom that shows roughly a GBA screen or more. Rooms: the zoom that
   * covers the whole play area between the top bar and the tab bar (rooms are padded to the
   * screen's shape, see VenueScene), the camera following the Player if any is cropped. Either
   * way the camera stays inside the map, the strip under the top bar and above the tab bar
   * allowed to show past it, and a map smaller than the screen sits in the middle.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const zoom = this.fitsWholeMap()
      ? coverZoom(this.scale.width, free, this.hood.width, this.hood.height)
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
