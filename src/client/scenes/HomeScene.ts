import Phaser from "phaser";
import { homeFurniture } from "../../shared/economy/home-layout";
import { isSummer } from "../../shared/economy/months";
import { isPowerCut } from "../../shared/economy/power";
import { HOME } from "../../shared/travel";
import { ASSETS } from "../game/assets";
import { fetchLife } from "../net/api";
import { type EconomyView, fetchEconomy } from "../net/economy";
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
    const view = await fetchEconomy().catch(() => null);
    if (!view || !this.scene.isActive()) return;
    const bed = this.findObject("bed");
    const bx = Math.floor((bed?.x ?? 16) / this.map.tileWidth);
    const by = Math.floor((bed?.y ?? 16) / this.map.tileHeight);
    const kind = view.home.lease?.kind ?? null;
    for (const p of homeFurniture(kind, view.appliances, isSummer(view.month)))
      this.placeFurniture(p.id, bx + p.dx, by + p.dy);
    this.watchPower(view);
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
    if (life) goTo(this, "street", { place: HOME, areaId: life.areaId } satisfies StreetData);
    else goTo(this, "map");
    this.goingOut = false;
  }
}
