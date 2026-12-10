import { companies } from "../../shared/companies";
import { brandStyle } from "../../shared/world/brands";
import type { StreetDoor } from "../../shared/world/neighbourhood";
import { generateVenue, type Venue } from "../../shared/world/venue";
import { TILE_SIZE } from "../game/constants";
import { type Arrival, addLabel, neighbourhoodFor, type StreetData, StreetScene, type VenueData } from "./StreetScene";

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
    } else {
      const company = companies.find((c) => c.name === door.label && c.officeHubId === place.id);
      this.venue = generateVenue({ kind: "office", label: door.label, ...(company ? { company: company.id } : {}) });
      this.plaqueStyle = OFFICE_PLAQUE;
    }
    this.hood = this.venue;
    return { banner: this.venue.title };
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
