import Phaser from "phaser";
import { type Place, placeKey } from "../../shared/travel";
import { setSoundPlace } from "../audio";
import type { Bridge } from "../bridge";
import { currentJourney, endJourney, insideHint, linesAt, takeRide } from "../metro/journey";
import { fetchLocation } from "../net/api";
import { toast } from "../toasts";
import type { StationData } from "./StationScene";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

/** The sea colour behind the diorama map, shown for a frame before the UI draws it. */
const SEA = 0x1a2f6b;

/**
 * The NCR Map (ADR 0002). The map itself is the diorama the UI draws (MapBoard), crisp at
 * any zoom; this scene tells the UI the map is showing and, when the Player arrives or taps
 * "go in", leaves for the place: Home itself, the street of a hub or station, or (on a metro
 * journey) the station's concourse or the platform the train pulled into.
 */
export class MapScene extends Phaser.Scene {
  private bridge!: Bridge;

  constructor() {
    super("map");
  }

  create(): void {
    this.bridge = this.registry.get("bridge") as Bridge;
    this.cameras.main.setBackgroundColor(SEA);
    const offs = [
      this.bridge.on("map:enter", (place) => this.enter(place)),
      this.bridge.on("nav:world", () => void this.backToWorld()),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
    });
    this.bridge.emit("scene:changed", this.scene.key);
    // The map is a diorama, not a place: the ambience fades out.
    setSoundPlace("map");
  }

  /** The Duniya tab: back to wherever the Player is standing. */
  private async backToWorld(): Promise<void> {
    const located = await fetchLocation();
    if (!this.scene.isActive()) return;
    if (!located) {
      goTo(this, "home");
      return;
    }
    if (located.location.trip) {
      toast("Abhi safar chal raha hai. Pahunch ke utarna!", "blue", "🚇");
      return;
    }
    this.enter(located.location.place);
  }

  private enter(place: Place): void {
    const journey = currentJourney();
    if (place.kind === "station") {
      if (journey?.mode === "quick") {
        // The quick journey runs on the map; it carries on from here.
        this.bridge.emit("metro:quick", { stationId: place.id });
        return;
      }
      const ride = takeRide(place.id);
      if (ride) {
        goTo(this, "station", {
          stationId: place.id,
          level: "platform",
          lineId: ride.lineId,
          alight: ride.heading,
        } satisfies StationData);
        return;
      }
      if (journey || insideHint()) {
        // Past the gates already: back on the paid side, at the foot of the escalators.
        const fromLine = insideHint() ? linesAt(place.id)[0]?.id : undefined;
        goTo(this, "station", { stationId: place.id, ...(fromLine ? { fromLine } : {}) } satisfies StationData);
        return;
      }
    }
    if (journey && placeKey(journey.to) === placeKey(place)) endJourney();
    if (place.kind === "home") goTo(this, "home");
    else goTo(this, "street", { place } satisfies StreetData);
  }
}
