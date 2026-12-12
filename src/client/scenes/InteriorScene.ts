import Phaser from "phaser";
import { realToGame } from "../../shared/clock";
import type { FriendId } from "../../shared/social/friends";
import { chaiPoint, friendsLeaving, officeFriends } from "../../shared/social/office";
import { type Place, presenceLocationId } from "../../shared/travel";
import { sfx } from "../audio";
import { roomSpot, type Spot } from "../audio/ambience";
import { ASSETS } from "../game/assets";
import { pixelToTile, tileCenter } from "../game/grid";
import { pinBelowHud } from "../game/hud-pin";
import { placeName } from "../game/places";
import { RoomPresence } from "../game/room-presence";
import { clockNow, worldHour } from "../game/world-hour";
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
  private presence: RoomPresence | null = null;
  /** Friends at the chai point now, to send home when their hours end while the Player stays. */
  private seated = new Map<
    FriendId,
    { tile: { x: number; y: number }; shown: Phaser.GameObjects.Components.Alpha[] }
  >();
  private nextLeaveCheck = 0;

  constructor() {
    super("interior");
  }

  init(data: { place: Place; door?: number }): void {
    this.place = data.place;
    this.door = data.door;
  }

  protected soundSpot(): Spot {
    return roomSpot(this.place.kind === "station" ? "station" : "office");
  }

  protected mapKey(): string {
    return this.place.kind === "station" ? ASSETS.stationMap : ASSETS.officeMap;
  }

  protected setupRoom(): void {
    this.addInteractable("exit", () => {
      sfx("door");
      goTo(this, "street", { place: this.place, door: this.door } satisfies StreetData);
    });

    // The name hangs as a board just under the top wall, in world space so it scales with the
    // room: on the wall itself the top bar and the festival lights hid it.
    const title = this.add
      .text(this.map.widthInPixels / 2, this.map.tileHeight + 7, placeName(this.place, null), {
        fontFamily: "system-ui, sans-serif",
        fontSize: "8px",
        color: "#f4f1de",
        backgroundColor: "#3b2a20",
        padding: { x: 4, y: 1 },
        resolution: 4,
      })
      .setOrigin(0.5)
      .setDepth(20);
    pinBelowHud(this, [title]);

    if (this.place.kind === "hub") this.seatFriends(this.place.id);

    const locationId = presenceLocationId(this.place);
    this.presence = locationId ? new RoomPresence(this, locationId) : null;
  }

  /** The chai point by the door, and each friend in the office on a stool or chair in front of it. */
  private seatFriends(hubId: string): void {
    this.seated.clear();
    this.nextLeaveCheck = 0;
    const spawn = this.findObject("spawn");
    if (!spawn) return;
    const t = realToGame(clockNow());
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
      const name = this.add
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
      this.seated.set(friend.id, { tile: seat.tile, shown: [sprite, name] });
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

  /** Every few seconds: a friend whose hours are over gets up and goes (the chair stays). */
  private sendHome(): void {
    if (this.seated.size === 0 || this.place.kind !== "hub" || this.time.now < this.nextLeaveCheck) return;
    this.nextLeaveCheck = this.time.now + 2000;
    const weekday = realToGame(clockNow()).weekday;
    for (const id of friendsLeaving([...this.seated.keys()], this.place.id, worldHour(), weekday)) {
      const seat = this.seated.get(id);
      this.seated.delete(id);
      if (!seat) continue;
      this.removeInteractableAt(seat.tile);
      this.tweens.add({ targets: seat.shown, alpha: 0, duration: 600 });
    }
  }

  update(): void {
    super.update();
    this.sendHome();
    this.presence?.update(this.game.loop.delta, this.avatar.x, this.avatar.y, this.facing);
  }
}
