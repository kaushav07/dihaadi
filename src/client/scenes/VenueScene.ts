import { companies } from "../../shared/companies";
import { brandStyle } from "../../shared/world/brands";
import type { StreetDoor, StreetNpc } from "../../shared/world/neighbourhood";
import { T } from "../../shared/world/tiles";
import { generateVenue, type Venue } from "../../shared/world/venue";
import { ASSETS } from "../game/assets";
import { TILE_SIZE } from "../game/constants";
import { type Arrival, addLabel, neighbourhoodFor, type StreetData, StreetScene, type VenueData } from "./StreetScene";

/** How far the backdrop reaches past the room on every side, in tiles. */
const BACKDROP_TILES = 64;

/** The outside wall a room's backdrop repeats, by outlet kind; offices show their glass. */
const EXTERIOR: Record<string, number> = {
  office: T.glass,
  hotel: T.hotelWall,
  mall: T.mallWall,
  cinema: T.cinemaWall,
};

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
    } else {
      const company = companies.find((c) => c.name === door.label && c.officeHubId === place.id);
      this.venue = generateVenue({ kind: "office", label: door.label, ...(company ? { company: company.id } : {}) });
      this.plaqueStyle = OFFICE_PLAQUE;
      this.exterior = EXTERIOR.office as number;
    }
    this.hood = this.venue;
    return { banner: this.venue.title };
  }

  /** Indoors, everyone who works or eats here is here (a room is only open when it is open). */
  protected peopleNow(): StreetNpc[] {
    return this.hood.npcs;
  }

  /** Indoors the lights are on. */
  protected drawNight(): void {}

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
    addLabel(
      this,
      (plaque.x + plaque.w / 2) * TILE_SIZE,
      (plaque.y + 0.5) * TILE_SIZE,
      plaque.w * TILE_SIZE - 2,
      title,
      this.plaqueStyle,
    );
  }

  protected enter(door: StreetDoor): void {
    if (door.target === "exit") this.leave("street", this.street satisfies StreetData);
  }
}
