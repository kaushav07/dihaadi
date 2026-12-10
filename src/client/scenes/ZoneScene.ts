import type { StreetDoor } from "../../shared/world/neighbourhood";
import { generateZone } from "../../shared/world/zone";
import type { ZoneMap } from "../../shared/world/zone-map";
import { type Arrival, drawZoneLabels, type StreetData, StreetScene, type ZoneData } from "./StreetScene";

/**
 * A Zone: a market or a landmark (India Gate, Sanjay Lake, a fort, a forest...) entered
 * through a gate in a street's bottom wall. Walked like the street; the gate at the top leads
 * back out to the street, in front of the gate used. The server still has the Player at the
 * street's place.
 */
export class ZoneScene extends StreetScene {
  private zone!: ZoneData;
  private map!: ZoneMap;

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
    return { banner: map.name };
  }

  protected drawLabels(): void {
    drawZoneLabels(this, this.map.labels);
  }

  protected enter(door: StreetDoor): void {
    if (door.target === "exit") this.leave("street", this.zone.street satisfies StreetData);
  }
}
