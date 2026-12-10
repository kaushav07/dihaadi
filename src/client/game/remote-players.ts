import type Phaser from "phaser";
import type { Position, PresentPlayer } from "../../shared/presence/protocol";
import { ASSETS } from "./assets";
import { approach } from "./interpolate";

type Remote = {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  target: Position;
};

/** Tints that tell other Players apart until avatars can be customised. */
const TINTS = [0xffffff, 0xa0e7a0, 0xa0c4ff, 0xffc6a0, 0xe0a0ff, 0xfff3a0];

function tintFor(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return TINTS[Math.abs(h) % TINTS.length] as number;
}

/**
 * Other Players' avatars in a room: a name label over each, gliding toward the
 * last position the server reported (updates arrive about five times a second).
 */
export class RemotePlayers {
  private players = new Map<string, Remote>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** Replaces everyone with a snapshot, leaving out the local Player. */
  reset(players: PresentPlayer[], selfId: string): void {
    this.clear();
    for (const p of players) if (p.id !== selfId) this.add(p);
  }

  add(player: PresentPlayer): void {
    this.remove(player.id);
    const sprite = this.scene.add.sprite(player.x, player.y, ASSETS.avatar, 0).setTint(tintFor(player.id)).setDepth(9);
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
      .setDepth(11);
    this.players.set(player.id, { sprite, label, target: { x: player.x, y: player.y, facing: player.facing } });
  }

  move(id: string, position: Position): void {
    const remote = this.players.get(id);
    if (remote) remote.target = position;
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
    for (const { sprite, label, target } of this.players.values()) {
      const next = approach(sprite, target, dtMs);
      const moving = Math.hypot(next.x - sprite.x, next.y - sprite.y) > 0.05;
      sprite.setPosition(next.x, next.y);
      label.setPosition(next.x, next.y - 8);
      if (moving) sprite.anims.play(`walk-${target.facing}`, true);
      else {
        sprite.anims.stop();
        sprite.setFrame(["down", "left", "right", "up"].indexOf(target.facing) * 3);
      }
    }
  }
}
