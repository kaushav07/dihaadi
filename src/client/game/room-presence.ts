import Phaser from "phaser";
import type { Facing } from "../../shared/presence/protocol";
import { PresenceClient } from "../net/presence";
import { createAvatarAnimations } from "../scenes/RoomScene";
import { RemotePlayers } from "./remote-players";

/**
 * Other Players in a room, live: joins the room's presence location, shows everyone else, and
 * sends the local Player's position. Positions travel relative to the room's own top-left, so a
 * room padded to fit a different screen (`offset`, in pixels) still puts people in the same spot.
 * Leaves when the scene shuts down.
 */
export class RoomPresence {
  private readonly client: PresenceClient;
  private readonly remotes: RemotePlayers;
  private readonly offset: { x: number; y: number };

  constructor(scene: Phaser.Scene, locationId: string, offset = { x: 0, y: 0 }) {
    createAvatarAnimations(scene);
    this.offset = offset;
    this.remotes = new RemotePlayers(scene);
    this.client = new PresenceClient({ locationId });
    const shift = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + offset.x, y: p.y + offset.y });
    const offs = [
      this.client.on("snapshot", ({ self, players }) => this.remotes.reset(players.map(shift), self)),
      this.client.on("join", (player) => this.remotes.add(shift(player))),
      this.client.on("move", ({ id, ...position }) => this.remotes.move(id, shift(position))),
      this.client.on("leave", ({ id }) => this.remotes.remove(id)),
      this.client.on("status", (status) => {
        if (status === "closed") this.remotes.clear();
      }),
    ];
    this.client.connect();
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
      this.client.disconnect();
      this.remotes.clear();
    });
  }

  /** Call every frame with the local Player's position in world pixels. */
  update(dtMs: number, x: number, y: number, facing: Facing): void {
    this.remotes.update(dtMs);
    this.client.updatePosition({
      x: Math.max(0, Math.round(x - this.offset.x)),
      y: Math.max(0, Math.round(y - this.offset.y)),
      facing,
    });
  }
}
