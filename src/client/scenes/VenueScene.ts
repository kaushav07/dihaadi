import type Phaser from "phaser";
import { companies } from "../../shared/companies";
import { brandStyle } from "../../shared/world/brands";
import { companyEmblem, outletEmblem } from "../../shared/world/emblems";
import type { StreetDoor, StreetNpc } from "../../shared/world/neighbourhood";
import { padFor, padRoom } from "../../shared/world/room-fit";
import { T } from "../../shared/world/tiles";
import { generateVenue, type Venue } from "../../shared/world/venue";
import { roomSpot, type Spot } from "../audio/ambience";
import { ASSETS } from "../game/assets";
import { TILE_SIZE, UI_BOTTOM, UI_TOP } from "../game/constants";
import { roomFit } from "../game/zoom";
import {
  type Arrival,
  addEmblem,
  addLabel,
  type Dressing,
  neighbourhoodFor,
  type StreetData,
  StreetScene,
  type VenueData,
} from "./StreetScene";

/** How far the backdrop reaches past the room on every side, in tiles. */
const BACKDROP_TILES = 64;

/** The outside wall a room's backdrop repeats, by outlet kind; offices show their glass. */
const EXTERIOR: Record<string, number> = {
  office: T.glass,
  hotel: T.hotelWall,
  mall: T.mallWall,
  cinema: T.cinemaWall,
};

/** The people who take orders in an Outlet (not ushers, guests or customers). */
const COUNTER_STAFF = new Set([
  "venue.cashier",
  "venue.barista",
  "venue.waiter",
  "venue.bartender",
  "venue.receptionist",
  "venue.concierge",
  "venue.bookseller",
  "venue.halwai",
  "venue.shopkeeper",
  "venue.dhaba-owner",
]);

/** Room names on glass: dark text on frosted white. */
const GLASS_SIGN = { bg: "#eef7fb", fg: "#1f2a44" };

/** Plaque colours for an office: quiet corporate navy. */
const OFFICE_PLAQUE = { bg: "#1f2a44", fg: "#f4f1de" };

/**
 * Inside an Outlet or an office tower: a room generated from the street door used to get
 * here, walked like the street. The exit puts the Player back outside that door.
 * Other Players are not shown in here (no presence in generated rooms yet).
 */
export class VenueScene extends StreetScene {
  private street!: VenueData["street"];
  private venue!: Venue;
  private plaqueStyle = OFFICE_PLAQUE;
  private exterior: number = T.wallCream;
  /** The emblem frame on the wall: the brand's, the Company's, or none for a plain tower. */
  private emblem: number | undefined;
  /** The Outlet this room is, so its staff can sell its menu; none in offices. */
  private outletName: string | null = null;

  constructor() {
    super("venue");
  }

  init(data: StreetData): void {
    const { street } = data as unknown as VenueData;
    this.street = street;
    super.init(street);
  }

  protected buildMap(): Arrival | null {
    const found = neighbourhoodFor(this.street);
    const door = found?.hood.doors[this.street.door];
    if (!found || !door) {
      this.scene.start("street", this.street);
      return null;
    }
    const { place, hood } = found;
    const outlet = door.outlet === undefined ? undefined : hood.outlets[door.outlet];
    if (outlet) {
      this.venue = generateVenue({ kind: "outlet", outlet, seed: `${place.kind}:${place.id}:${door.outlet}` });
      this.plaqueStyle = brandStyle(outlet.name, outlet.kind);
      this.exterior = EXTERIOR[outlet.kind] ?? T.wallCream;
      this.emblem = outletEmblem(outlet.name, outlet.kind);
      this.outletName = outlet.name;
    } else {
      const company = companies.find((c) => c.name === door.label && c.officeHubId === place.id);
      this.venue = generateVenue({ kind: "office", label: door.label, ...(company ? { company: company.id } : {}) });
      this.plaqueStyle = OFFICE_PLAQUE;
      this.exterior = EXTERIOR.office as number;
      this.emblem = companyEmblem(company?.id);
    }
    this.venue = this.fillScreen(this.venue);
    this.hood = this.venue;
    return { banner: this.venue.title };
  }

  /** Staff behind the counter sell the Outlet's menu; the canteen and booths sell their own. */
  protected shopOf(npc: StreetNpc): string | null {
    if (this.outletName && !npc.wander && COUNTER_STAFF.has(npc.lineSetId)) return `outlet:${this.outletName}`;
    return super.shopOf(npc);
  }

  /**
   * The room made the screen's shape: extra floor either side (or at the bottom on a phone) so
   * it fills the whole view with no dark margin round it.
   */
  private fillScreen(venue: Venue): Venue {
    const free = this.scale.height - UI_TOP - UI_BOTTOM;
    const { padW, padH } = roomFit(this.scale.width, free, venue.width, venue.height);
    const { map, shift } = padRoom(venue, padFor(padW, padH));
    const move = <L extends { x: number; y: number }>(l: L): L => ({ ...l, ...shift(l) });
    return { ...map, plaque: move(venue.plaque), labels: venue.labels.map(move) };
  }

  /** Indoors, everyone who works or eats here is here (a room is only open when it is open). */
  protected peopleNow(): StreetNpc[] {
    return this.hood.npcs;
  }

  /** Indoors: no side quest givers, and walking in is not arriving anywhere new. */
  protected worldPlace(): null {
    return null;
  }

  /** Indoors the lights are on. */
  protected drawNight(): void {}

  /** Indoors: no weather; festival lights along the walls. */
  protected dressing(): Dressing {
    return "indoors";
  }

  /** An office hums with AC and keyboards; an Outlet with customers. */
  protected soundSpot(): Spot {
    return roomSpot(this.outletName ? "outlet" : "office");
  }

  protected fitsWholeMap(): boolean {
    return true;
  }

  /**
   * Round the room, the building it is in: its outside wall, dimmed, so a wide screen shows
   * the building rather than a void. A shadow round the room's edge lifts it off the wall.
   */
  protected drawBackdrop(): void {
    const key = `backdrop-${this.exterior}`;
    if (!this.textures.exists(key)) {
      const canvas = this.textures.createCanvas(key, TILE_SIZE, TILE_SIZE);
      const source = this.textures.get(ASSETS.tileset).getSourceImage() as CanvasImageSource;
      const ctx = canvas?.getContext();
      if (canvas && ctx) {
        const sx = (this.exterior % 4) * TILE_SIZE;
        const sy = Math.floor(this.exterior / 4) * TILE_SIZE;
        ctx.drawImage(source, sx, sy, TILE_SIZE, TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE);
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
    const shadow = this.add.graphics().setDepth(-1);
    for (let k = 4; k >= 1; k--) shadow.fillStyle(0x000000, 0.14).fillRect(-k, -k + 2, w + k * 2, h + k * 2);
  }

  protected drawLabels(): void {
    const { plaque, title } = this.venue;
    const name = addLabel(
      this,
      (plaque.x + plaque.w / 2) * TILE_SIZE,
      (plaque.y + 0.5) * TILE_SIZE,
      plaque.w * TILE_SIZE - 2,
      title,
      this.plaqueStyle,
    );
    this.emblemBeside(name);
    for (const label of this.venue.labels) {
      const text = addLabel(
        this,
        (label.x + label.w / 2) * TILE_SIZE,
        (label.y + 0.5) * TILE_SIZE,
        label.w * TILE_SIZE - 2,
        label.text,
        label.tone === "brand" ? OFFICE_PLAQUE : GLASS_SIGN,
      );
      if (label.tone === "brand") this.emblemBeside(text);
    }
  }

  /** The emblem just left of a name on the wall, when there is one. */
  private emblemBeside(name: Phaser.GameObjects.Text): void {
    if (this.emblem === undefined) return;
    addEmblem(this, name.x - name.displayWidth / 2 - TILE_SIZE / 2 - 1, name.y, this.emblem, false);
  }

  protected enter(door: StreetDoor): void {
    if (door.target === "exit") this.leave("street", this.street satisfies StreetData);
  }
}
