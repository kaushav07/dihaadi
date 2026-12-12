import type Phaser from "phaser";
import type { Facing, Point, Position, PresentPlayer } from "../../shared/presence/protocol";
import { ASSETS } from "./assets";
import { directionFromVelocity } from "./direction";
import { approach, walkAlong } from "./interpolate";

type Remote = {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  target: Position;
  /** Street path points still to walk, oldest first; empty in rooms. */
  path: Point[];
  /** The way the avatar faces: the way it walks along a path, then the path's final facing. */
  facing: Facing;
};

/** Tints that tell other Players apart until avatars can be customised. */
const TINTS = [0xffffff, 0xa0e7a0, 0xa0c4ff, 0xffc6a0, 0xe0a0ff, 0xfff3a0];

function tintFor(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return TINTS[Math.abs(h) % TINTS.length] as number;
}

/** The server puts a Player here until their first position arrives; nobody is drawn there. */
const atSpawn = (p: Point) => p.x === 0 && p.y === 0;

export type RemotePlayersOptions = {
  /** Depth for an avatar standing at `y` (streets sort people by row); defaults to a fixed 9. */
  depthAt?: (y: number) => number;
};

/**
 * Other Players' avatars: a name label over each. In rooms they glide toward the last position the
 * server reported (about five a second); in streets they walk the batched paths (`follow`).
 */
export class RemotePlayers {
  private players = new Map<string, Remote>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly options: RemotePlayersOptions = {},
  ) {}

  /** Replaces everyone with a snapshot, leaving out the local Player. */
  reset(players: PresentPlayer[], selfId: string): void {
    this.clear();
    for (const p of players) if (p.id !== selfId) this.add(p);
  }

  add(player: PresentPlayer): void {
    this.remove(player.id);
    const visible = !atSpawn(player);
    const sprite = this.scene.add
      .sprite(player.x, player.y, ASSETS.avatar, 0)
      .setTint(tintFor(player.id))
      .setDepth(this.depth(player.y))
      .setVisible(visible);
    const label = this.scene.add
      .text(player.x, player.y - 10, player.name, {
        fontFamily: "system-ui, sans-serif",
        fontSize: "8px",
        color: "#f4f1de",
        backgroundColor: "#1b1b2fb0",
        padding: { x: 2, y: 1 },
        resolution: 4,
      })
      .setOrigin(0.5, 1)
      .setDepth(11)
      .setVisible(visible);
    this.players.set(player.id, {
      sprite,
      label,
      target: { x: player.x, y: player.y, facing: player.facing },
      path: [],
      facing: player.facing,
    });
  }

  move(id: string, position: Position): void {
    const remote = this.players.get(id);
    if (!remote) return;
    remote.target = position;
    remote.path = [];
    remote.facing = position.facing;
  }

  /** A street path: walk these points after any still ahead, then face `facing`. */
  follow(id: string, points: readonly Point[], facing: Facing): void {
    const remote = this.players.get(id);
    const end = points[points.length - 1];
    if (!remote || !end) return;
    if (!remote.sprite.visible) {
      // First sighting: appear where the path ends rather than walking in from the spawn point.
      this.show(remote, end);
      remote.path = [];
    } else remote.path.push(...points.map((p) => ({ x: p.x, y: p.y })));
    remote.target = { x: end.x, y: end.y, facing };
  }

  remove(id: string): void {
    const remote = this.players.get(id);
    if (!remote) return;
    remote.sprite.destroy();
    remote.label.destroy();
    this.players.delete(id);
  }

  clear(): void {
    for (const id of [...this.players.keys()]) this.remove(id);
  }

  /** Call every frame. */
  update(dtMs: number): void {
    for (const remote of this.players.values()) {
      const { sprite, target } = remote;
      if (!sprite.visible) {
        if (atSpawn(target)) continue;
        this.show(remote, target);
      }
      let next: Point;
      let moving: boolean;
      if (remote.path.length > 0) {
        const walked = walkAlong(sprite, remote.path, dtMs);
        next = walked.at;
        remote.path = walked.queue;
        moving = walked.moved !== null;
        if (walked.moved) remote.facing = directionFromVelocity(walked.moved.x, walked.moved.y, remote.facing);
        if (remote.path.length === 0) remote.facing = target.facing;
      } else {
        next = approach(sprite, target, dtMs);
        moving = Math.hypot(next.x - sprite.x, next.y - sprite.y) > 0.05;
        remote.facing = target.facing;
      }
      sprite.setPosition(next.x, next.y).setDepth(this.depth(next.y));
      remote.label.setPosition(next.x, next.y - 8);
      if (moving) sprite.anims.play(`walk-${remote.facing}`, true);
      else {
        sprite.anims.stop();
        sprite.setFrame(["down", "left", "right", "up"].indexOf(remote.facing) * 3);
      }
    }
  }

  private show(remote: Remote, at: Point): void {
    remote.sprite.setPosition(at.x, at.y).setVisible(true);
    remote.label.setPosition(at.x, at.y - 8).setVisible(true);
  }

  private depth(y: number): number {
    return this.options.depthAt ? this.options.depthAt(y) : 9;
  }
}
