import Phaser from "phaser";
import { type Place, presenceLocationId } from "../../shared/travel";
import { ASSETS } from "../game/assets";
import { placeName } from "../game/places";
import { RemotePlayers } from "../game/remote-players";
import { PresenceClient } from "../net/presence";
import { RoomScene } from "./RoomScene";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

/**
 * Inside an office hub or a metro station. Every hub shares one template map and
 * every station another (v0.1). Other Players here are shown live; the exit leads
 * out to the place's street.
 */
export class InteriorScene extends RoomScene {
  private place!: Place;
  /** The street door the Player came in by, so leaving puts them back outside it. */
  private door: number | undefined;
  private presence: PresenceClient | null = null;
  private remotes!: RemotePlayers;

  constructor() {
    super("interior");
  }

  init(data: { place: Place; door?: number }): void {
    this.place = data.place;
    this.door = data.door;
  }

  protected mapKey(): string {
    return this.place.kind === "station" ? ASSETS.stationMap : ASSETS.officeMap;
  }

  protected setupRoom(): void {
    this.addInteractable("exit", () =>
      goTo(this, "street", { place: this.place, door: this.door } satisfies StreetData),
    );

    // The name sits on the top wall, in world space, so it scales with the room.
    this.add
      .text(this.map.widthInPixels / 2, 8, placeName(this.place, null), {
        fontFamily: "system-ui, sans-serif",
        fontSize: "8px",
        color: "#f4f1de",
        resolution: 4,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.remotes = new RemotePlayers(this);
    const locationId = presenceLocationId(this.place);
    if (!locationId) return;
    const presence = new PresenceClient({ locationId });
    this.presence = presence;
    const offs = [
      presence.on("snapshot", ({ self, players }) => this.remotes.reset(players, self)),
      presence.on("join", (player) => this.remotes.add(player)),
      presence.on("move", ({ id, ...position }) => this.remotes.move(id, position)),
      presence.on("leave", ({ id }) => this.remotes.remove(id)),
      presence.on("status", (status) => {
        if (status === "closed") this.remotes.clear();
      }),
    ];
    presence.connect();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
      presence.disconnect();
      this.presence = null;
    });
  }

  update(): void {
    super.update();
    this.remotes.update(this.game.loop.delta);
    this.presence?.updatePosition({
      x: Math.round(this.avatar.x),
      y: Math.round(this.avatar.y),
      facing: this.facing,
    });
  }
}
