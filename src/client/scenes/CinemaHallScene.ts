import type Phaser from "phaser";
import {
  canBook,
  canFinish,
  SEAT_POLL_MS,
  type Show,
  type ShowView,
  screenAt,
  seatsToFill,
  showById,
  showClock,
  type TicketView,
} from "../../shared/cinema";
import { hallLocationId } from "../../shared/presence/rooms";
import { generateCinemaHall } from "../../shared/world/mall-rooms";
import type { StreetDoor } from "../../shared/world/neighbourhood";
import { T } from "../../shared/world/tiles";
import { malls } from "../../shared/world/zones";
import type { Spot } from "../audio/ambience";
import { TILE_SIZE, UI_TOP } from "../game/constants";
import { fetchCinema, finishFilm } from "../net/api";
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

  /** A dark hall: just the AC. */
  protected soundSpot(): Spot {
    return "cinema";
  }
  private title: Phaser.GameObjects.Text | null = null;
  private screenText!: Phaser.GameObjects.Text;
  private clockText!: Phaser.GameObjects.Text;
  private screenBand!: Phaser.GameObjects.Graphics;
  private sat = false;
  private claiming = false;
  private claimed = false;
  private nextTick = 0;
  /** Every seat as drawn now (shifted with the room), and which are shown with someone in them. */
  private seats: Record<string, { x: number; y: number }> = {};
  private shown = new Set<string>();
  private nextPoll = 0;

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
    this.nextPoll = 0;
  }

  protected buildMap(): Arrival | null {
    const mall = malls.find((m) => m.id === this.hall.mallId);
    const show = mall ? showById(mall.id, this.hall.show.id) : undefined;
    if (!mall || !show) {
      this.scene.start("zone", this.room.zone);
      return null;
    }
    this.show = show;
    this.presenceId = hallLocationId(mall.id, show.id);
    const mine = this.hall.ticket.seat;
    const taken = new Set(this.hall.show.taken.filter((s) => s !== mine));
    const hall = generateCinemaHall(mall, show.audi, taken, mine);
    const { venue, shift } = this.fillScreen(hall);
    this.venue = venue;
    this.hood = venue;
    const seat = hall.seats[mine];
    this.seat = seat ? shift(seat) : { x: -1, y: -1 };
    this.seats = Object.fromEntries(Object.entries(hall.seats).map(([id, t]) => [id, shift(t)]));
    this.shown = taken;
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
    this.title = addLabel(this, w / 2, (this.venue.plaque.y + 0.5) * TILE_SIZE, 10 * TILE_SIZE, this.show.movie.title, {
      bg: "#1b1b2f",
      fg: "#ffd166",
    });
    this.pinPlaque(this.title);
    // What is on screen, on a silver band kept at the top of the view (the hall is taller than the
    // screen, and the Player sits near the back), and the clock under it.
    this.screenBand = this.add.graphics().setDepth(49);
    this.screenText = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "6px",
        color: "#1b1b2f",
        align: "center",
        wordWrap: { width: 12 * TILE_SIZE },
        resolution: 6,
      })
      .setOrigin(0.5, 0)
      .setDepth(50);
    this.clockText = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, sans-serif",
        fontSize: "6px",
        color: "#ffd166",
        resolution: 6,
      })
      .setOrigin(0.5, 0)
      .setDepth(50);
    this.tick();
  }

  update(time: number): void {
    super.update(time);
    this.placeScreen();
    if (time >= this.nextPoll) {
      this.nextPoll = time + SEAT_POLL_MS;
      this.pollSeats();
    }
    if (time < this.nextTick) return;
    this.nextTick = time + 500;
    this.tick();
  }

  /** While the box office still sells this show, late bookers fill their seats as they buy. */
  private pollSeats(): void {
    if (!this.show || !canBook(this.show, this.now()) || document.hidden) return;
    void fetchCinema(this.hall.mallId).then((listing) => {
      const show = listing?.shows.find((s) => s.id === this.show.id);
      if (!show || !this.scene.isActive()) return;
      for (const id of seatsToFill(this.shown, show.taken, this.hall.ticket.seat)) {
        const at = this.seats[id];
        if (!at) continue;
        this.shown.add(id);
        this.setDecoTile(at.x, at.y, T.cinemaSeatTaken);
      }
    });
  }

  /** Moves the film along with the World Clock; sitting down and staying to the end. */
  private tick(): void {
    if (!this.screenText) return;
    const now = this.now();
    const phase = screenAt(this.show, now);
    // The film's name is on its plaque, pinned above the band when the top wall is cropped.
    this.screenText.setText(phase.text);
    this.clockText.setText(`${showClock(now)} · ends ${showClock(this.show.endsAt)}`);
    const at = this.playerTile();
    if (!this.sat && at.x === this.seat.x && at.y === this.seat.y) {
      this.sat = true;
      toast(`Seat ${this.hall.ticket.seat}. Phone silent. Ab bas dekho.`, "gold", "🎬");
    }
    if (this.sat && !this.claimed && !this.claiming && canFinish(this.show, now)) void this.claim();
  }

  /** Keeps the screen band at the top of the camera's view, under the top bar. */
  private placeScreen(): void {
    if (!this.screenText) return;
    const cam = this.cameras.main;
    const view = cam.worldView;
    // Under the top bar, and under the film's plaque when that is pinned there too.
    const plaqueBottom = this.title ? (this.title.getBottomCenter().y ?? 0) : 0;
    const top = Math.max(view.y + UI_TOP / cam.zoom + 2, plaqueBottom + 2);
    const width = Math.min(view.width - 8, 14 * TILE_SIZE);
    this.screenText.setWordWrapWidth(width - 8).setPosition(view.centerX, top + 3);
    const height = this.screenText.height + 6;
    this.screenBand
      .clear()
      .fillStyle(0xe9f1f7, 0.95)
      .fillRoundedRect(view.centerX - width / 2, top, width, height, 3)
      .lineStyle(1, 0xbfd7ea, 1)
      .strokeRoundedRect(view.centerX - width / 2, top, width, height, 3);
    this.clockText.setPosition(view.centerX, top + height + 2);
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
