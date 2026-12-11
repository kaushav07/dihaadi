import { showClock } from "../../shared/cinema";
import type { StreetDoor, StreetPlace } from "../../shared/world/neighbourhood";
import { generateZone } from "../../shared/world/zone";
import type { ZoneMap } from "../../shared/world/zone-map";
import { fetchCinema } from "../net/api";
import type { HallData } from "./CinemaHallScene";
import type { MallRoomData } from "./MallShopScene";
import {
  type Arrival,
  drawZoneLabels,
  type StreetData,
  StreetScene,
  streetPlaceOf,
  type ZoneData,
} from "./StreetScene";

/**
 * A Zone: a market or a landmark (India Gate, Sanjay Lake, a fort, a forest...) entered
 * through a gate in a street's bottom wall, or a mall. Walked like the street; the gate at the
 * top leads back out to the street, in front of the gate used. A mall's shop doors lead into
 * the shops and its audi entry into the cinema hall. The server still has the Player at the
 * street's place.
 */
export class ZoneScene extends StreetScene {
  private zone!: ZoneData;
  private map!: ZoneMap;
  /** Asking the cinema for tickets: a second tap on the audi door waits. */
  private checkingTicket = false;

  constructor() {
    super("zone");
  }

  init(data: StreetData): void {
    this.zone = data as unknown as ZoneData;
    super.init(this.zone.street);
  }

  protected buildMap(): Arrival | null {
    const map = generateZone(this.zone.zone);
    if (!map) {
      this.scene.start("street", this.zone.street);
      return null;
    }
    this.map = map;
    this.hood = map;
    this.checkingTicket = false;
    const inner = this.zone.inner;
    return inner !== undefined && map.doors[inner] ? { door: inner, banner: null } : { banner: map.name };
  }

  /** Out in the Zone, still at the street's place as far as the server knows. */
  protected worldPlace(): { place: StreetPlace; zone: string | null } | null {
    const place = streetPlaceOf(this.zone.street.place, this.zone.street.areaId);
    return place ? { place, zone: this.zone.zone } : null;
  }

  protected drawLabels(): void {
    drawZoneLabels(this, this.map.labels);
  }

  protected enter(door: StreetDoor): void {
    const index = this.hood.doors.indexOf(door);
    const back: ZoneData = { street: this.zone.street, zone: this.zone.zone };
    if (door.target === "exit") this.leave("street", this.zone.street satisfies StreetData);
    else if (door.target === "shop") this.leave("mallshop", { zone: back, door: index } satisfies MallRoomData);
    else if (door.target === "hall") void this.toHall(back, index, door.label);
  }

  /**
   * The usher at the audi: a ticket for a show whose hall is open lets the Player in; otherwise
   * they are sent to the box office, or told when the doors open.
   */
  private async toHall(back: ZoneData, index: number, label: string): Promise<void> {
    if (this.checkingTicket) return;
    this.checkingTicket = true;
    const listing = await fetchCinema(this.zone.zone).catch(() => null);
    this.checkingTicket = false;
    if (!this.scene.isActive()) return;
    if (!listing) {
      this.say(label, ["Usher: 'Network nahi hai, sir. Ticket QR khulta nahi.'"]);
      return;
    }
    const offset = listing.now - Date.now();
    const now = listing.now;
    const held = listing.tickets
      .filter((t) => !t.watched)
      .map((t) => ({ ticket: t, show: listing.shows.find((s) => s.id === t.showId) }))
      .filter((x): x is { ticket: (typeof x)["ticket"]; show: NonNullable<(typeof x)["show"]> } => x.show !== undefined)
      .filter((x) => x.show.endsAt > now)
      .sort((a, b) => a.show.startsAt - b.show.startsAt);
    const inside = held.find((x) => now >= x.show.doorsAt);
    if (inside) {
      this.leave("hall", {
        zone: back,
        door: index,
        mallId: listing.mall.id,
        ticket: inside.ticket,
        show: inside.show,
        offset,
      } satisfies HallData);
      return;
    }
    const next = held[0];
    this.say(
      label,
      next
        ? [`Usher: '${next.show.movie.title}? Audi ${showClock(next.show.doorsAt)} pe khulega. Tab tak popcorn le lo.'`]
        : ["Usher: 'Ticket dikhao, sir. Nahi hai? Box office wahan hai.'"],
    );
  }
}
