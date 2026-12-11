import type Phaser from "phaser";
import {
  canFinish,
  type Show,
  type ShowView,
  screenAt,
  showById,
  showClock,
  type TicketView,
} from "../../shared/cinema";
import { generateCinemaHall } from "../../shared/world/mall-rooms";
import type { StreetDoor } from "../../shared/world/neighbourhood";
import { malls } from "../../shared/world/zones";
import { TILE_SIZE } from "../game/constants";
import { finishFilm } from "../net/api";
import { setNeeds } from "../shop-state";
import { toast } from "../toasts";
import { type MallRoomData, MallRoomScene } from "./MallShopScene";
import { type Arrival, addLabel, type StreetData, type ZoneData } from "./StreetScene";

/** What the hall needs: the ticket and its show, and the server clock's lead over this one. */
export type HallData = MallRoomData & { mallId: string; ticket: TicketView; show: ShowView; offset: number };

/**
 * A multiplex audi, dark: the screen at the top plays the show by the World Clock (ads, four
 * acts, the interval, credits), so sitting through it is about two and a half game hours.
 * The Player's seat is the one empty tile in its row; sit in it and stay to the end for the
 * film's lift (the server checks the time). Walk out by the EXIT any time.
 */
export class CinemaHallScene extends MallRoomScene {
  private hall!: HallData;
  private show!: Show;
  private seat = { x: 0, y: 0 };
  private screenText!: Phaser.GameObjects.Text;
  private clockText!: Phaser.GameObjects.Text;
  private sat = false;
  private claiming = false;
  private claimed = false;
  private nextTick = 0;

  constructor() {
    super("hall");
  }

  init(data: StreetData): void {
    this.hall = data as unknown as HallData;
    super.init(data);
    this.sat = false;
    this.claiming = false;
    this.claimed = false;
    this.nextTick = 0;
  }

  protected buildMap(): Arrival | null {
    const mall = malls.find((m) => m.id === this.hall.mallId);
    const show = mall ? showById(mall.id, this.hall.show.id) : undefined;
    if (!mall || !show) {
      this.scene.start("zone", this.room.zone);
      return null;
    }
    this.show = show;
    const mine = this.hall.ticket.seat;
    const taken = new Set(this.hall.show.taken.filter((s) => s !== mine));
    const hall = generateCinemaHall(mall, show.audi, taken, mine);
    const { venue, shift } = this.fillScreen(hall);
    this.venue = venue;
    this.hood = venue;
    const seat = hall.seats[mine];
    this.seat = seat ? shift(seat) : { x: -1, y: -1 };
    return { banner: `${show.movie.title} · Seat ${mine}` };
  }

  private now(): number {
    return Date.now() + this.hall.offset;
  }

  /** The screen's words over the silver screen, and the clock in the corner; the hall dimmed. */
  protected drawLabels(): void {
    const w = this.hood.width * TILE_SIZE;
    const pad = 64 * TILE_SIZE;
    this.add
      .graphics()
      .setDepth(40)
      .fillStyle(0x05030a, 0.55)
      .fillRect(-pad, 2 * TILE_SIZE + 4, w + pad * 2, this.hood.height * TILE_SIZE + pad);
    const screenRow = this.venue.plaque.y + 1;
    this.screenText = this.add
      .text(w / 2, (screenRow + 0.5) * TILE_SIZE, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "6px",
        color: "#1b1b2f",
        align: "center",
        wordWrap: { width: w - 6 * TILE_SIZE },
        resolution: 6,
      })
      .setOrigin(0.5)
      .setDepth(50);
    addLabel(this, w / 2, (this.venue.plaque.y + 0.5) * TILE_SIZE, 10 * TILE_SIZE, this.show.movie.title, {
      bg: "#1b1b2f",
      fg: "#ffd166",
    });
    this.clockText = this.add
      .text(w - TILE_SIZE, (this.hood.height - 1.5) * TILE_SIZE, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "6px",
        color: "#ffd166",
        resolution: 6,
      })
      .setOrigin(1, 0.5)
      .setDepth(50);
    this.tick();
  }

  update(time: number): void {
    super.update(time);
    if (time < this.nextTick) return;
    this.nextTick = time + 500;
    this.tick();
  }

  /** Moves the film along with the World Clock; sitting down and staying to the end. */
  private tick(): void {
    if (!this.screenText) return;
    const now = this.now();
    const phase = screenAt(this.show, now);
    this.screenText.setText(phase.text);
    this.clockText.setText(`${showClock(now)} · ends ${showClock(this.show.endsAt)}`);
    const at = this.playerTile();
    if (!this.sat && at.x === this.seat.x && at.y === this.seat.y) {
      this.sat = true;
      toast(`Seat ${this.hall.ticket.seat}. Phone silent. Ab bas dekho.`, "gold", "🎬");
    }
    if (this.sat && !this.claimed && !this.claiming && canFinish(this.show, now)) void this.claim();
  }

  private async claim(): Promise<void> {
    this.claiming = true;
    const result = await finishFilm(this.hall.ticket.id).catch(() => null);
    this.claiming = false;
    if (!result) return;
    this.claimed = true;
    if (!result.ok) {
      if (result.error === "already_watched") return;
      this.claimed = false;
      return;
    }
    setNeeds(result.needs);
    this.bridge.emit("life:changed", undefined);
    toast(`${result.movie} khatam. Paisa vasool (thoda sa). +Energy, better mood.`, "green", "🍿");
  }

  protected enter(door: StreetDoor): void {
    if (door.target === "exit") this.leave("zone", { ...this.room.zone, inner: this.room.door } satisfies ZoneData);
  }
}
