import { showClock, ticketToUse } from "../../shared/cinema";
import { realToGame, weekdayOf } from "../../shared/clock";
import { dressIndiaGate, indiaGateOuting, type Outing } from "../../shared/world/india-gate";
import type { StreetDoor, StreetPlace } from "../../shared/world/neighbourhood";
import { generateZone } from "../../shared/world/zone";
import type { ZoneMap } from "../../shared/world/zone-map";
import { zoneById } from "../../shared/world/zones";
import { type Spot, zoneSpot } from "../audio/ambience";
import { clockNow, worldHour } from "../game/world-hour";
import { fetchCinema } from "../net/api";
import type { HallData } from "./CinemaHallScene";
import type { MallRoomData } from "./MallShopScene";
import {
  type Arrival,
  type Dressing,
  drawZoneLabels,
  type StreetData,
  StreetScene,
  streetPlaceOf,
  type ZoneData,
} from "./StreetScene";

/** Whether it is a Sunday morning or evening on the World Clock (dev `?date=` pins it). */
function sundayOuting(): Outing | null {
  const d = realToGame(clockNow());
  return indiaGateOuting(weekdayOf(d.year, d.month, d.day), worldHour());
}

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
    const base = generateZone(this.zone.zone);
    const outing = this.zone.zone === "india-gate" ? sundayOuting() : null;
    const map = base && outing ? dressIndiaGate(base, outing) : base;
    if (!map) {
      this.scene.start("street", this.zone.street);
      return null;
    }
    this.map = map;
    this.hood = map;
    this.checkingTicket = false;
    const inner = this.zone.inner;
    if (inner !== undefined && map.doors[inner]) return { door: inner, banner: null };
    return { banner: outing ? `${map.name} · Sunday ${outing === "morning" ? "subah" : "shaam"}` : map.name };
  }

  /**
   * Markets and landmarks are open to the sky: the weather and flowers show, with lighter
   * festival decorations than the street. A mall is indoors: festival lights only.
   */
  protected dressing(): Dressing {
    return zoneById(this.zone.zone)?.kind === "mall" ? "indoors" : "zone";
  }

  /** A market murmurs, a park has birds or crickets, a mall plays its pad. */
  protected soundSpot(): Spot {
    return zoneSpot(zoneById(this.zone.zone));
  }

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
    const use = ticketToUse(listing.tickets, listing.shows, listing.now);
    if (use?.open) {
      this.leave("hall", {
        zone: back,
        door: index,
        mallId: listing.mall.id,
        ticket: use.ticket,
        show: use.show,
        offset: listing.now - Date.now(),
      } satisfies HallData);
      return;
    }
    this.say(
      label,
      use
        ? [`Usher: '${use.show.movie.title}? Audi ${showClock(use.show.doorsAt)} pe khulega. Tab tak popcorn le lo.'`]
        : ["Usher: 'Ticket dikhao, sir. Nahi hai? Box office wahan hai.'"],
    );
  }
}
