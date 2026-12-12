import Phaser from "phaser";
import { homeFurniture } from "../../shared/economy/home-layout";
import { isSummer } from "../../shared/economy/months";
import { isPowerCut } from "../../shared/economy/power";
import { HOME } from "../../shared/travel";
import { sfx } from "../audio";
import { onEconomy, refreshOnOpen } from "../economy-state";
import { ASSETS } from "../game/assets";
import { fetchLife } from "../net/api";
import type { EconomyView } from "../net/economy";
import { RoomScene } from "./RoomScene";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

/** How often the room checks the grid (power cuts follow the World Clock hour). */
const POWER_CHECK_MS = 10_000;

/**
 * The Player's Home: private, so no presence. The laptop opens the Laptop panel; the door
 * leads out to the street of their Home Area (or the NCR Map if the Area is unknown). The room
 * is furnished for where the Player lives (PG bunks, a 1RK's kitchen slab, a shared flat's sofa)
 * and what they own (inverter, RO); in a power cut it goes dark unless the inverter has charge.
 */
export class HomeScene extends RoomScene {
  private goingOut = false;
  private dark: Phaser.GameObjects.Rectangle | null = null;
  private powerText: Phaser.GameObjects.Text | null = null;
  /** Tiles furnished for the home and what is owned, and what they were furnished for. */
  private placed: { x: number; y: number }[] = [];
  private furnishedFor = "";

  constructor() {
    super("home");
  }

  protected mapKey(): string {
    return ASSETS.homeMap;
  }

  protected setupRoom(): void {
    this.addInteractable("laptop", () => {
      this.panelOpen = true;
      this.bridge.emit("laptop:open", undefined);
    });
    this.addInteractable("door", () => void this.goOutside());
    void this.furnish();
  }

  private async furnish(): Promise<void> {
    const view = await refreshOnOpen();
    if (!view || !this.scene.isActive()) return;
    this.placeFor(view);
    this.watchPower(view);
    // A purchase or a move from the phone refurnishes the room at once, not on the next visit.
    const off = onEconomy((next) => {
      if (next && this.scene.isActive()) this.placeFor(next);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  /** Puts the furniture for `view`'s home and appliances in place, replacing what was there. */
  private placeFor(view: EconomyView): void {
    const kind = view.home.lease?.kind ?? null;
    const summer = isSummer(view.month);
    const key = JSON.stringify([kind, view.appliances, summer]);
    if (key === this.furnishedFor) return;
    this.furnishedFor = key;
    for (const { x, y } of this.placed) this.removeFurniture(x, y);
    this.placed = [];
    const bed = this.findObject("bed");
    const bx = Math.floor((bed?.x ?? 16) / this.map.tileWidth);
    const by = Math.floor((bed?.y ?? 16) / this.map.tileHeight);
    const stand = this.avatarTile();
    for (const p of homeFurniture(kind, view.appliances, summer)) {
      const x = bx + p.dx;
      const y = by + p.dy;
      // Never wall the Player in: a piece does not land on the tile they stand on.
      if (x === stand.x && y === stand.y) continue;
      if (this.placeFurniture(p.id, x, y)) this.placed.push({ x, y });
    }
  }

  /** Darkens the room during a power cut; the inverter keeps a soft light on while it has charge. */
  private watchPower(view: EconomyView): void {
    const { width, height } = this.scale;
    this.dark = this.add.rectangle(0, 0, width, height, 0x0b1026, 0).setOrigin(0).setScrollFactor(0).setDepth(50);
    this.powerText = this.add
      .text(width / 2, 12, "", {
        fontFamily: "monospace",
        fontSize: "12px",
        color: "#ffe08a",
        backgroundColor: "#0b1026",
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(51)
      .setPadding(6, 3, 6, 3)
      .setVisible(false);
    const check = () => {
      const cut = isPowerCut(view.power.cityId, Date.now());
      const backup = (view.power.inverter ?? 0) > 0;
      this.dark?.setFillStyle(0x0b1026, cut ? (backup ? 0.25 : 0.6) : 0);
      this.powerText
        ?.setText(cut ? (backup ? "Light gayi! Inverter on 🔋" : "Light gayi! Fan band, andhera.") : "")
        .setVisible(cut);
    };
    check();
    const timer = this.time.addEvent({ delay: POWER_CHECK_MS, loop: true, callback: check });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => timer.remove());
  }

  private async goOutside(): Promise<void> {
    if (this.goingOut) return;
    this.goingOut = true;
    const life = await fetchLife().catch(() => null);
    if (!this.scene.isActive()) return;
    if (life) {
      sfx("door");
      goTo(this, "street", { place: HOME, areaId: life.areaId } satisfies StreetData);
    } else goTo(this, "map");
    this.goingOut = false;
  }
}
