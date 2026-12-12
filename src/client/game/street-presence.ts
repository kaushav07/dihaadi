import Phaser from "phaser";
import type { Facing } from "../../shared/presence/protocol";
import { PathBatcher } from "../../shared/presence/street";
import { PresenceClient } from "../net/presence";
import { createAvatarAnimations } from "../scenes/RoomScene";
import { RemotePlayers } from "./remote-players";

/**
 * Other Players out in a street (or a market or landmark off it), live: joins the street's presence
 * location, draws everyone else walking their paths, and sends the local Player's walk in batches
 * (at most one every 1.5 s, nothing while standing still) so a busy street stays cheap.
 * Leaves when the scene shuts down.
 */
export class StreetPresence {
  private readonly client: PresenceClient;
  private readonly remotes: RemotePlayers;
  private readonly batcher = new PathBatcher();

  constructor(scene: Phaser.Scene, locationId: string, depthAt: (y: number) => number) {
    createAvatarAnimations(scene);
    this.remotes = new RemotePlayers(scene, { depthAt });
    this.client = new PresenceClient({ locationId });
    const offs = [
      this.client.on("snapshot", ({ self, players }) => this.remotes.reset(players, self)),
      this.client.on("join", (player) => this.remotes.add(player)),
      this.client.on("move", ({ id, ...position }) => this.remotes.move(id, position)),
      this.client.on("path", ({ id, points, facing }) => this.remotes.follow(id, points, facing)),
      this.client.on("leave", ({ id }) => this.remotes.remove(id)),
      this.client.on("status", (status) => {
        // A fresh socket starts at the server's spawn point: send where we are straight away.
        if (status === "open") this.batcher.reset();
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
    const batch = this.batcher.record({ x, y }, facing, Date.now());
    if (batch) this.client.sendPath(batch);
  }
}
