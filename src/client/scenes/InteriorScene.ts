import Phaser from "phaser";
import { realToGame } from "../../shared/clock";
import { chaiPoint, officeFriends } from "../../shared/social/office";
import { type Place, presenceLocationId } from "../../shared/travel";
import { ASSETS } from "../game/assets";
import { pixelToTile, tileCenter } from "../game/grid";
import { placeName } from "../game/places";
import { RemotePlayers } from "../game/remote-players";
import { worldHour } from "../game/world-hour";
import { PresenceClient } from "../net/presence";
import { RoomScene } from "./RoomScene";
import { npcFrame, type StreetData } from "./StreetScene";
import { goTo } from "./transition";

/**
 * Inside an office hub or a metro station. Every hub shares one template map and
 * every station another (v0.1). Other Players here are shown live; the exit leads
 * out to the place's street. In an office, friends who are here (Ritika in work hours) sit at the
 * chai point; talking to one opens what you can do together.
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

    if (this.place.kind === "hub") this.seatFriends(this.place.id);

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

  /** The chai point by the door, and each friend in the office on a stool or chair in front of it. */
  private seatFriends(hubId: string): void {
    const spawn = this.findObject("spawn");
    if (!spawn) return;
    const t = realToGame(Date.now());
    const friends = officeFriends(hubId, worldHour(), t.weekday);
    const point = chaiPoint(
      pixelToTile(spawn.x ?? 0, spawn.y ?? 0),
      friends.map((f) => f.id),
    );
    for (const f of point.furniture) this.placeFurniture(f.id, f.tile.x, f.tile.y);
    for (const seat of point.seats) {
      const friend = friends.find((f) => f.id === seat.friendId);
      if (!friend || !this.placeFurniture(seat.seat, seat.tile.x, seat.tile.y)) continue;
      const at = tileCenter(seat.tile);
      const sprite = this.add.sprite(at.x, at.y - 3, ASSETS.npcs, npcFrame(friend.sprite, "down", 0)).setDepth(8);
      this.add
        .text(at.x, at.y - 14, friend.name, {
          fontFamily: "system-ui, sans-serif",
          fontSize: "6px",
          color: "#ffffff",
          backgroundColor: friend.colour,
          padding: { x: 2, y: 1 },
          resolution: 4,
        })
        .setOrigin(0.5)
        .setDepth(20);
      this.addInteractableAt(seat.tile, () => {
        sprite.setFrame(npcFrame(friend.sprite, "down", 0));
        this.panelOpen = true;
        this.bridge.emit("friend:talk", { friendId: friend.id });
      });
    }
    const off = this.bridge.on("dialogue:closed", () => {
      this.panelOpen = false;
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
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
