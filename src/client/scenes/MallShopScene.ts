import { hallLocationId, mallShopLocationId } from "../../shared/presence/rooms";
import { brandStyle } from "../../shared/world/brands";
import { outletEmblem } from "../../shared/world/emblems";
import { generateMallShop } from "../../shared/world/mall-rooms";
import { openMallShops } from "../../shared/world/mall-shops";
import type { StreetDoor, StreetNpc } from "../../shared/world/neighbourhood";
import { padFor, padRoom } from "../../shared/world/room-fit";
import { T } from "../../shared/world/tiles";
import type { Venue } from "../../shared/world/venue";
import { generateZone } from "../../shared/world/zone";
import { malls } from "../../shared/world/zones";
import type { Spot } from "../audio/ambience";
import { ASSETS } from "../game/assets";
import { TILE_SIZE, UI_BOTTOM, UI_TOP } from "../game/constants";
import { pinBelowHud } from "../game/hud-pin";
import { RoomPresence } from "../game/room-presence";
import { roomFit } from "../game/zoom";
import {
  type Arrival,
  addEmblem,
  addLabel,
  type Dressing,
  type StreetData,
  StreetScene,
  type ZoneData,
} from "./StreetScene";
import { tileFrame } from "./season-fx";

/** What a room inside a mall needs: the mall Zone to go back to, and the door used in it. */
export type MallRoomData = { zone: ZoneData; door: number };

/** How far the backdrop reaches past the room on every side, in tiles. */
const BACKDROP_TILES = 64;

/**
 * A room inside a mall (a shop, a cinema hall), full screen like an Outlet. The exit puts the
 * Player back in the mall, in front of the door they came in by. The server still has them at
 * the street with the mall's gate, which is where it checks every purchase.
 */
export abstract class MallRoomScene extends StreetScene {
  protected room!: MallRoomData;
  protected venue!: Venue;
  /** The room's presence location, set once the room is built; null shows nobody else. */
  protected presenceId: string | null = null;
  /** How far padding to the screen moved the room, in pixels (others' screens may differ). */
  private padOffset = { x: 0, y: 0 };
  private presence: RoomPresence | null = null;

  init(data: StreetData): void {
    this.room = data as unknown as MallRoomData;
    this.presenceId = null;
    this.presence = null;
    super.init(this.room.zone.street);
  }

  create(): void {
    super.create();
    // Other Players in the same shop or show are shown live, like in an office.
    if (this.presenceId) this.presence = new RoomPresence(this, this.presenceId, this.padOffset);
  }

  update(time: number): void {
    super.update(time);
    this.presence?.update(this.game.loop.delta, this.avatar.x, this.avatar.y, this.facing);
  }

  /** The room padded to the screen's shape; `shift` moves anything placed by tile with it. */
  protected fillScreen(venue: Venue): {
    venue: Venue;
    shift: (t: { x: number; y: number }) => { x: number; y: number };
  } {
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const { padW, padH } = roomFit(this.scale.width, free, venue.width, venue.height);
    const { map, shift } = padRoom(venue, padFor(padW, padH));
    const origin = shift({ x: 0, y: 0 });
    this.padOffset = { x: origin.x * TILE_SIZE, y: origin.y * TILE_SIZE };
    const move = <L extends { x: number; y: number }>(l: L): L => ({ ...l, ...shift(l) });
    return { venue: { ...map, plaque: move(venue.plaque), labels: venue.labels.map(move) }, shift };
  }

  protected peopleNow(): StreetNpc[] {
    return this.hood.npcs;
  }

  protected worldPlace(): null {
    return null;
  }

  /** Inside a mall shop or the cinema: festival lights only. */
  protected dressing(): Dressing {
    return "indoors";
  }

  /** Still the mall's pad and footfall in here. */
  protected soundSpot(): Spot {
    return "mall";
  }

  protected drawNight(): void {}

  protected fitsWholeMap(): boolean {
    return true;
  }

  /** The mall's wall round the room, dimmed, so a wide screen shows the building. */
  protected drawBackdrop(): void {
    const tile = T.mallWall;
    const key = `backdrop-${tile}`;
    if (!this.textures.exists(key)) {
      const canvas = this.textures.createCanvas(key, TILE_SIZE, TILE_SIZE);
      const source = this.textures.get(ASSETS.tileset).getSourceImage() as CanvasImageSource;
      const ctx = canvas?.getContext();
      if (canvas && ctx) {
        ctx.drawImage(
          source,
          (tile % 4) * TILE_SIZE,
          Math.floor(tile / 4) * TILE_SIZE,
          TILE_SIZE,
          TILE_SIZE,
          0,
          0,
          TILE_SIZE,
          TILE_SIZE,
        );
        ctx.fillStyle = "rgba(12, 10, 24, 0.62)";
        ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
        canvas.refresh();
      }
    }
    const pad = BACKDROP_TILES * TILE_SIZE;
    const w = this.hood.width * TILE_SIZE;
    const h = this.hood.height * TILE_SIZE;
    this.add
      .tileSprite(-pad, -pad, w + pad * 2, h + pad * 2, key)
      .setOrigin(0)
      .setDepth(-2);
  }

  /**
   * Pins the room's name with its plaque: the plaque's tiles are copied over the wall and slide
   * with the name (and `extra`, an emblem) to just below the top bar when the camera crops the
   * top wall, so the name is never read off bare floor.
   */
  protected pinPlaque(label: Phaser.GameObjects.Text, extra: Phaser.GameObjects.Image[] = []): void {
    const { plaque } = this.venue;
    const tiles = Array.from({ length: plaque.w }, (_, i) =>
      this.add
        .image(
          (plaque.x + i + 0.5) * TILE_SIZE,
          (plaque.y + 0.5) * TILE_SIZE,
          ASSETS.tileset,
          tileFrame(this, T.plaque),
        )
        .setDepth(label.depth - 0.5),
    );
    pinBelowHud(this, [...tiles, label, ...extra]);
  }

  protected enter(door: StreetDoor): void {
    if (door.target === "exit") this.leave("zone", { ...this.room.zone, inner: this.room.door } satisfies ZoneData);
  }
}

/**
 * Inside a mall shop: racks, shelves or counters by what it sells, the cashier at the till
 * (talk to them to buy), the brand's name and emblem on the wall.
 */
export class MallShopScene extends MallRoomScene {
  private shopName = "";

  constructor() {
    super("mallshop");
  }

  protected buildMap(): Arrival | null {
    const mall = malls.find((m) => m.id === this.room.zone.zone);
    const name = mall ? generateZone(this.room.zone.zone)?.doors[this.room.door]?.shop : undefined;
    const shop = mall && name ? openMallShops(mall).find((s) => s.name === name) : undefined;
    if (!mall || !shop) {
      this.scene.start("zone", this.room.zone);
      return null;
    }
    this.shopName = shop.name;
    this.venue = this.fillScreen(generateMallShop(mall, shop)).venue;
    this.presenceId = mallShopLocationId(mall.id, shop.name);
    this.hood = this.venue;
    return { banner: `${shop.name} · ${mall.name}` };
  }

  protected drawLabels(): void {
    const { plaque, title } = this.venue;
    const text = addLabel(
      this,
      (plaque.x + plaque.w / 2) * TILE_SIZE,
      (plaque.y + 0.5) * TILE_SIZE,
      plaque.w * TILE_SIZE - 2,
      title,
      brandStyle(this.shopName, "mall"),
    );
    const emblem = outletEmblem(this.shopName, "mall");
    const badge =
      emblem === undefined
        ? null
        : addEmblem(this, text.x - text.displayWidth / 2 - TILE_SIZE / 2 - 1, text.y, emblem, false);
    this.pinPlaque(text, badge ? [badge] : []);
  }
}
