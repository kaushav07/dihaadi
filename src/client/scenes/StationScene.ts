import Phaser from "phaser";
import { ncrMap } from "../../shared/map";
import { clockText, type Heading, inService, nextTrains, originDepartures, stopIndex } from "../../shared/metro-rules";
import type { MetroState } from "../../shared/metro-trip";
import { defaultSystem, type GateSystem, gateSystem, systemsAt } from "../../shared/rrts";
import { placeKey } from "../../shared/travel";
import type { StreetDoor, StreetNpc } from "../../shared/world/neighbourhood";
import {
  generateConcourse,
  generatePlatform,
  type StationMap,
  stationFixture,
  TRAIN_DOOR_XS,
} from "../../shared/world/station";
import { announce } from "../audio";
import { roomSpot, type Spot } from "../audio/ambience";
import { nextStop } from "../audio/announce";
import { pinBelowHud } from "../game/hud-pin";
import { metroMoment } from "../game/world-day";
import { arrivingCall, nextStationCall } from "../metro/calls";
import { gateMedia, gateState } from "../metro/gate";
import {
  currentJourney,
  endJourney,
  lineOf,
  linesAt,
  nextLeg,
  rememberRide,
  setInsideHint,
  stationName,
} from "../metro/journey";
import { boardRow, boardText, canBoard, DWELL, LEAVE, type TrainPhase, trainPhase } from "../metro/platform";
import { tapOutLine } from "../metro/tap-out";
import { travelTo } from "../net/api";
import { fetchMetro, metroError, rideTrain, tapIn, tapOut } from "../net/metro";
import { toast } from "../toasts";
import { type Arrival, addLabel, type Dressing, neighbourhoodFor, type StreetData, StreetScene } from "./StreetScene";

/** How a station scene starts: which level, and where on it. */
export type StationData = {
  stationId: string;
  level?: "concourse" | "platform";
  /** The platform's line. */
  lineId?: string;
  /** Concourse: arrive on the paid side (down the escalator from this line's platform). */
  fromLine?: string;
  /** Platform: just stepped off a train on this track. */
  alight?: Heading;
  /** Concourse: whose (Namo Bharat's own, or the metro's); left out, the station's first. */
  system?: GateSystem;
};

const TILE = 16;

const SIGN_DARK = { bg: "#1f2a44", fg: "#f4f1de" };
const BOARD = { bg: "#101418", fg: "#ffb000" };
/** Boards and signs hang overhead: above people (depth 10 and up), so nobody standing under one hides it. */
const BOARD_DEPTH = 20;

type Train = {
  heading: Heading;
  body: Phaser.GameObjects.Container;
  doors: Phaser.GameObjects.Rectangle[];
  phase: TrainPhase;
};

const hex = (colour: string) => Number.parseInt(colour.slice(1), 16);

/**
 * Inside a Delhi Metro station (shared/world/station.ts): the concourse with its ticket counter,
 * TVMs and AFC gates, or a line's platform where trains run to the timetable on the World Clock.
 * The server decides every rupee and every gate (api/metro); this scene shows it happen.
 */
export class StationScene extends StreetScene {
  private sd!: StationData;
  private station!: StationMap;
  private metro: MetroState | null = null;
  private busy = false;
  private trains: Train[] = [];
  private boardLabels: { heading: Heading; text: Phaser.GameObjects.Text }[] = [];
  private flaps = new Map<StreetDoor, Phaser.GameObjects.Rectangle[]>();
  /** When the platform last announced a train (Date.now()), so two at once make one call. */
  private calledAt = 0;
  /** On board, waiting for the Player to pick a stop. */
  private aboard: Heading | null = null;

  constructor() {
    super("station");
  }

  init(data: StreetData): void {
    this.sd = data as unknown as StationData;
    this.trains = [];
    this.boardLabels = [];
    this.flaps = new Map();
    this.aboard = null;
    this.busy = false;
    super.init({ place: { kind: "station", id: this.sd.stationId } });
  }

  private get line() {
    return this.sd.lineId ? lineOf(this.sd.lineId) : undefined;
  }

  protected buildMap(): Arrival | null {
    const id = this.sd.stationId;
    if (!ncrMap.stations.some((s) => s.id === id)) {
      this.scene.start("map");
      return null;
    }
    const level = this.sd.level === "platform" && this.line ? "platform" : "concourse";
    if (level === "platform" && this.line) {
      const map = generatePlatform(id, this.line.id);
      const spawn = this.sd.alight ? map.alight[this.sd.alight] : map.paidSpawn;
      this.station = { ...map, spawn };
      this.hood = this.station;
      return { banner: this.sd.alight ? `${stationName(id)} · ${this.line.name}` : null };
    }
    const system = this.concourseSystem;
    const lines = linesAt(id)
      .filter((l) => gateSystem(l.id) === system)
      .map((l) => ({ id: l.id, name: l.name }));
    const map = generateConcourse(id, lines, { system, interchange: systemsAt(id).length > 1 });
    let spawn = map.spawn;
    if (this.sd.fromLine) {
      const esc = map.doors.find((d) => d.metro === `up:${this.sd.fromLine}`);
      spawn = esc ? { x: esc.tile.x, y: esc.tile.y + 1 } : map.paidSpawn;
    }
    this.station = { ...map, spawn };
    this.hood = this.station;
    const name = system === "rrts" ? "Namo Bharat (RRTS) Station" : "Metro Station";
    return { banner: this.sd.fromLine ? null : `${stationName(id)} ${name}` };
  }

  /** Whose concourse this is: as asked, else the line just ridden's, else the station's first. */
  private get concourseSystem(): GateSystem {
    const here = systemsAt(this.sd.stationId);
    const want = this.sd.system ?? (this.sd.fromLine ? gateSystem(this.sd.fromLine) : undefined);
    return want && here.includes(want) ? want : defaultSystem(this.sd.stationId);
  }

  /** Station life: commuters by day; after the last train only the guard and the counter stay. */
  protected peopleNow(): StreetNpc[] {
    const open = linesAt(this.sd.stationId).some((l) => inService(l, this.sd.stationId, metroMoment()));
    return open ? this.hood.npcs : this.hood.npcs.filter((n) => !n.wander && !n.lineSetId.endsWith("commuter"));
  }

  protected drawNight(): void {}

  /** Indoors: no weather; festival lights along the walls. */
  protected dressing(): Dressing {
    return "indoors";
  }

  /** The concourse's echoing hall, or the platform's rumble of trains. */
  protected soundSpot(): Spot {
    return roomSpot("station", this.station.level);
  }

  protected fitsWholeMap(): boolean {
    return true;
  }

  protected drawBackdrop(): void {
    const pad = 64 * TILE;
    this.add
      .rectangle(-pad, -pad, this.hood.width * TILE + pad * 2, this.hood.height * TILE + pad * 2, 0x14161c)
      .setOrigin(0)
      .setDepth(-2);
  }

  create(): void {
    super.create();
    if (!this.station) return;
    const offs = [
      this.bridge.on("metro:changed", (state) => {
        this.metro = state;
      }),
      this.bridge.on("metro:board", (choice) => this.onBoardChoice(choice)),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
    });
    void fetchMetro().then((state) => {
      this.metro = state;
      setInsideHint(Boolean(state?.inside));
      this.greet();
    });
    if (this.station.level === "platform") this.buildTrains();
    this.time.addEvent({ delay: 200, loop: true, callback: () => this.tick() });
    this.tick();
  }

  /** A word on arriving: where to go next on the journey. */
  private greet(): void {
    const journey = currentJourney();
    if (!journey || this.sd.fromLine) return;
    const here = this.sd.stationId;
    const leg = nextLeg(here, journey);
    if (this.station.level === "platform" && this.sd.alight && !leg) {
      toast(`Pahunch gaye: ${stationName(here)}. Neeche jao, tap out karo.`, "green", "🚇");
    } else if (
      this.station.level === "platform" &&
      this.sd.alight &&
      leg?.kind === "ride" &&
      leg.lineId !== this.sd.lineId
    ) {
      toast(`Interchange! ${lineOf(leg.lineId)?.name ?? leg.lineId} ke liye neeche jao.`, "gold", "⇄");
    } else if (this.station.level === "concourse" && !this.metro?.inside && leg?.kind === "ride") {
      const media = this.metro?.card ? "Card se gate pe tap karo" : "Counter ya TVM se token ya card lo";
      toast(`${media}, phir ${lineOf(leg.lineId)?.name ?? ""} ka platform.`, "blue", "🎫");
    }
  }

  // ---- Labels, boards and gates ----

  protected drawLabels(): void {
    const s = this.station;
    if (s.level === "concourse") {
      for (const b of s.boards) {
        const line = b.lineId ? lineOf(b.lineId) : undefined;
        if (!line) continue;
        const colour = line.colour;
        const ends = `${stationName(line.stations[0] as string)} ⇄ ${stationName(line.stations.at(-1) as string)}`;
        addLabel(this, (b.tile.x + 0.5) * TILE, b.tile.y * TILE, TILE * 5, `${line.name} ↑`, {
          bg: colour,
          fg: "#ffffff",
        });
        addLabel(this, (b.tile.x + 0.5) * TILE, b.tile.y * TILE + 9, TILE * 5, ends, SIGN_DARK).setScale(0.6);
      }
      for (const d of s.doors) {
        const fixture = stationFixture(d.metro);
        if (fixture === "counter") this.sign(d, d.metro === "rrts:counter" ? "Ticket Office" : "Customer Care");
        if (fixture === "tvm" && d.tile.x === 18) this.sign(d, d.metro === "rrts:tvm" ? "QR TVM" : "TVM", 0.5);
        if (fixture === "gate-in" || fixture === "gate-out") this.drawFlaps(d);
      }
      addLabel(this, 10.5 * TILE, s.gateRow * TILE - 10, TILE * 8, "← Entry · Exit →", SIGN_DARK);
      addLabel(this, 10.5 * TILE, (s.height - 1) * TILE - 2, TILE * 4, "Way out", {
        bg: "#2e7d32",
        fg: "#fff",
      }).setDepth(BOARD_DEPTH);
      // The name sits above the line boards; with the top of the hall cropped it stays under the top bar.
      pinBelowHud(this, [addLabel(this, 10.5 * TILE, 5, TILE * 14, `${stationName(this.sd.stationId)}`, SIGN_DARK)]);
      return;
    }
    const line = this.line;
    if (!line) return;
    this.drawTracks();
    pinBelowHud(this, [
      addLabel(this, 12 * TILE, 0.5 * TILE, TILE * 16, `${stationName(this.sd.stationId)} · ${line.name}`, {
        bg: line.colour,
        fg: "#ffffff",
      }),
    ]);
    const board = s.boards[0]?.tile ?? { x: 12, y: 5 };
    this.add
      .rectangle((board.x - 3.5) * TILE, (board.y - 1.6) * TILE, TILE * 8, TILE * 1.5, 0x101418)
      .setOrigin(0)
      .setStrokeStyle(1, 0x3a3f4a)
      .setDepth(BOARD_DEPTH);
    (["up", "down"] as const).forEach((heading, i) => {
      const text = this.add
        .text((board.x - 3.3) * TILE, (board.y - 1.5 + i * 0.7) * TILE, "", {
          fontFamily: "monospace",
          fontSize: "6px",
          color: BOARD.fg,
          resolution: 4 * Math.max(1, window.devicePixelRatio || 1),
        })
        .setDepth(BOARD_DEPTH + 0.1);
      this.boardLabels.push({ heading, text });
    });
  }

  private sign(d: StreetDoor, text: string, dx = 0): void {
    addLabel(this, (d.tile.x + 0.5 + dx) * TILE, d.tile.y * TILE - 4, TILE * 4, text, SIGN_DARK).setDepth(BOARD_DEPTH);
  }

  /** Two red flaps across a gate; they slide back to let the Player through. */
  private drawFlaps(d: StreetDoor): void {
    const x = d.tile.x * TILE;
    const y = d.tile.y * TILE + 6;
    const left = this.add
      .rectangle(x + 2, y, 6, 4, 0xd62828)
      .setOrigin(0, 0)
      .setDepth(9);
    const right = this.add
      .rectangle(x + 8, y, 6, 4, 0xd62828)
      .setOrigin(0, 0)
      .setDepth(9);
    this.add
      .rectangle(x + (stationFixture(d.metro) === "gate-in" ? 2 : 11), d.tile.y * TILE + 1, 3, 3, 0x2dc653)
      .setOrigin(0)
      .setDepth(9);
    this.flaps.set(d, [left, right]);
  }

  private openGate(d: StreetDoor, open: boolean): void {
    const [left, right] = this.flaps.get(d) ?? [];
    if (!left || !right) return;
    const colour = open ? 0x2dc653 : 0xd62828;
    left.setFillStyle(colour);
    right.setFillStyle(colour);
    this.tweens.add({ targets: left, scaleX: open ? 0.15 : 1, duration: 180 });
    this.tweens.add({
      targets: right,
      scaleX: open ? 0.15 : 1,
      x: open ? d.tile.x * TILE + 13 : d.tile.x * TILE + 8,
      duration: 180,
    });
  }

  /** Rails on both tracks, and the platform screen markings. */
  private drawTracks(): void {
    const g = this.add.graphics().setDepth(1);
    const w = this.hood.width * TILE;
    for (const row of this.station.trackRows) {
      const y = row * TILE;
      g.fillStyle(0x3b3127, 1).fillRect(TILE, y + 6, w - 2 * TILE, 20);
      for (let x = TILE; x < w - TILE; x += 6) g.fillStyle(0x5a4a3a, 1).fillRect(x, y + 8, 3, 16);
      g.fillStyle(0xb8bec6, 1)
        .fillRect(TILE, y + 11, w - 2 * TILE, 2)
        .fillRect(TILE, y + 20, w - 2 * TILE, 2);
    }
    for (const x of TRAIN_DOOR_XS) {
      g.fillStyle(0xffd400, 0.8).fillRect(x * TILE + 2, (this.station.trackRows[0] + 2) * TILE + 1, 12, 2);
      g.fillStyle(0xffd400, 0.8).fillRect(x * TILE + 2, (this.station.trackRows[1] - 1) * TILE + 13, 12, 2);
    }
  }

  // ---- Trains ----

  private buildTrains(): void {
    const line = this.line;
    if (!line) return;
    const colour = hex(line.colour);
    for (const heading of ["up", "down"] as const) {
      const row = heading === "up" ? this.station.trackRows[0] : this.station.trackRows[1];
      const len = (this.hood.width - 2) * TILE;
      const body = this.add.container(TILE, row * TILE + 4).setDepth(heading === "up" ? 3 : 30);
      const shell = this.add.rectangle(0, 0, len, 26, 0xdfe3e8).setOrigin(0).setStrokeStyle(1, 0x5b6470);
      const stripe = this.add.rectangle(0, 17, len, 4, colour).setOrigin(0);
      const parts: Phaser.GameObjects.GameObject[] = [shell, stripe];
      for (let x = 6; x < len - 6; x += 12) parts.push(this.add.rectangle(x, 4, 8, 7, 0x2a3440).setOrigin(0));
      for (let car = 1; car < 6; car++)
        parts.push(this.add.rectangle((len * car) / 6, 0, 1, 26, 0x5b6470).setOrigin(0));
      const doors: Phaser.GameObjects.Rectangle[] = [];
      for (const dx of TRAIN_DOOR_XS) {
        const door = this.add
          .rectangle((dx - 1) * TILE + 2, 2, 12, 22, 0x9aa3ad)
          .setOrigin(0)
          .setStrokeStyle(1, 0x4a525c);
        doors.push(door);
        parts.push(door);
      }
      body.add(parts);
      body.setVisible(false);
      this.trains.push({ heading, body, doors, phase: { phase: "away" } });
    }
  }

  /** Each tick: the boards count down and trains come and go by the timetable. */
  private tick(): void {
    const line = this.line;
    if (this.station.level !== "platform" || !line) return;
    const now = metroMoment();
    for (const heading of ["up", "down"] as const) {
      const calls = nextTrains(line, this.sd.stationId, heading, now, 1, DWELL + LEAVE);
      const call = calls[0];
      const label = this.boardLabels.find((b) => b.heading === heading);
      const terminus = stationName(heading === "up" ? (line.stations.at(-1) as string) : (line.stations[0] as string));
      const ends = stopIndex(line, this.sd.stationId) === (heading === "up" ? line.stations.length - 1 : 0);
      if (label) {
        const status = ends ? "" : call ? boardText(call, now.minuteOfDay) : this.closedText(line.id);
        label.text.setText(boardRow(heading === "up" ? "▲" : "▼", terminus, status, ends));
      }
      const train = this.trains.find((t) => t.heading === heading);
      if (!train) continue;
      const phase: TrainPhase = ends ? { phase: "away" } : trainPhase(call, now.minuteOfDay);
      if (train.phase.phase === "away" && phase.phase === "arriving" && this.aboard === null)
        this.callTrain(heading === "up" ? (line.stations.at(-1) as string) : (line.stations[0] as string));
      this.moveTrain(train, phase);
    }
  }

  /** The chime and "train towards … is arriving", once for trains pulling in together. */
  private callTrain(terminusId: string): void {
    if (Date.now() - this.calledAt < 8000) return;
    this.calledAt = Date.now();
    announce(arrivingCall(terminusId));
  }

  /** After the last train: when the first one runs (today's if it is still early, else tomorrow's). */
  private closedText(lineId: string): string {
    const now = metroMoment();
    const today = originDepartures(lineId, now.weekday)[0];
    const first =
      today !== undefined && now.minuteOfDay < today ? today : originDepartures(lineId, (now.weekday + 1) % 7)[0];
    return first === undefined ? "Closed" : `First ${clockText(first)}`;
  }

  private moveTrain(train: Train, phase: TrainPhase): void {
    if (this.aboard === train.heading && phase.phase !== "away") {
      // The Player is aboard: hold the train (and its open doors) until they pick a stop.
      return;
    }
    train.phase = phase;
    const w = this.hood.width * TILE;
    // Top-track trains run right to left, bottom-track left to right.
    const dir = train.heading === "up" ? -1 : 1;
    let x = TILE;
    if (phase.phase === "away") {
      train.body.setVisible(false);
      return;
    }
    if (phase.phase === "arriving") x = TILE - dir * w * (1 - phase.t) ** 2;
    if (phase.phase === "leaving") x = TILE + dir * w * phase.t ** 2;
    train.body.setVisible(true).setX(x);
    const open = phase.phase === "stopped" ? phase.t : 0;
    for (const door of train.doors) door.setScale(1 - open * 0.85, 1).setAlpha(1 - open * 0.6);
  }

  // ---- Using the station ----

  protected enter(door: StreetDoor): void {
    if (this.busy) return;
    if (door.target === "exit") {
      this.wayOut();
      return;
    }
    if (door.target !== "metro" || !door.metro) return;
    const m = door.metro;
    if (m === "counter" || m === "tvm") {
      this.bridge.emit("metro:counter", { stationId: this.sd.stationId, machine: m });
      return;
    }
    if (m === "rrts:counter" || m === "rrts:tvm") {
      this.bridge.emit("metro:counter", { stationId: this.sd.stationId, machine: "qr" });
      return;
    }
    if (m === "switch:rrts" || m === "switch:dmrc") {
      this.leave("station", {
        stationId: this.sd.stationId,
        level: "concourse",
        system: m === "switch:rrts" ? "rrts" : "dmrc",
      } satisfies StationData);
      return;
    }
    if (m === "gate-in" || m === "rrts:gate-in") void this.gateIn(door);
    else if (m === "gate-out" || m === "rrts:gate-out") void this.gateOut(door);
    else if (m.startsWith("up:"))
      this.leave("station", {
        stationId: this.sd.stationId,
        level: "platform",
        lineId: m.slice(3),
      } satisfies StationData);
    else if (m === "down")
      this.leave("station", {
        stationId: this.sd.stationId,
        level: "concourse",
        fromLine: this.sd.lineId,
      } satisfies StationData);
    else if (m === "board:up" || m === "board:down") this.tryBoard(m === "board:up" ? "up" : "down");
  }

  private async gateIn(door: StreetDoor): Promise<void> {
    const here = this.sd.stationId;
    const now = metroMoment();
    const system = this.concourseSystem;
    if (!linesAt(here).some((l) => gateSystem(l.id) === system && inService(l, here, now))) {
      this.say("Guard", ["Station band hai bhai. Last train ja chuki. Subah aana."]);
      return;
    }
    // The state may not have arrived yet (straight from the street to the gate): ask before refusing.
    this.busy = true;
    this.metro = await gateState(this.metro, system, here, fetchMetro);
    this.busy = false;
    if (this.metro?.inside) {
      // Past the gates already (a ride cut short when the game was closed, so this session
      // started on the free side): through the gate again, to tap out on the paid side.
      setInsideHint(true);
      toast("Aap pehle se gate ke andar ho. Exit gate se tap out karo.", "blue", "🚇");
      this.openGate(door, true);
      this.passThrough(door, () => this.openGate(door, false));
      return;
    }
    const media = gateMedia(this.metro, system, here);
    if (!media) {
      this.say("Gate", [
        system === "rrts"
          ? "*beep beep* QR ticket lo (machine ya phone se), ya NCMC card tap karo. Metro token yahan nahi."
          : "*beep beep* Pehle ticket lo: token ya Smart Card, counter ya TVM se.",
      ]);
      return;
    }
    this.busy = true;
    const r = await tapIn(media, system);
    this.busy = false;
    if (!r.ok) {
      this.say("Gate", [`*beep beep* ${metroError(r.error)}`]);
      return;
    }
    this.metro = r.state;
    setInsideHint(true);
    const note = media === "card" ? `Card: ₹${r.state.card?.balance ?? 0}` : media === "qr" ? "QR scan" : "Token andar";
    toast(`Tap! ${note}`, "green", "✓");
    this.openGate(door, true);
    this.passThrough(door, () => this.openGate(door, false));
  }

  private async gateOut(door: StreetDoor): Promise<void> {
    // A token or QR is paid for at the counter: the gate only takes it back, plus any excess fare.
    const media = this.metro?.inside?.media;
    this.busy = true;
    const r = await tapOut(this.concourseSystem);
    this.busy = false;
    if (!r.ok) {
      if (r.error === "card_low") {
        const due = Number(r.body.due ?? 0);
        this.say("Gate", [
          `*beep beep* Kiraya ₹${due}, card mein kam hai. Excess fare counter (TVM) pe recharge karo.`,
        ]);
        this.bridge.emit("metro:counter", { stationId: this.sd.stationId, machine: "tvm" });
      } else this.say("Gate", [`*beep beep* ${metroError(r.error)}`]);
      return;
    }
    this.metro = r.state;
    setInsideHint(false);
    const line = tapOutLine({ media, charged: r.charged, state: r.state });
    if (line) toast(line, "gold", "🚇");
    this.bridge.emit("life:changed", undefined);
    this.openGate(door, true);
    this.passThrough(door, () => this.openGate(door, false));
  }

  /** Leaving by the way out: into the street, or on along the journey. */
  private wayOut(): void {
    const journey = currentJourney();
    const here = this.sd.stationId;
    const leg = nextLeg(here, journey);
    if (journey && leg?.kind === "walk") {
      // A walking link (Noida Sector 52 to 51): out, across, into the next station.
      void this.walkOn({ kind: "station", id: leg.to });
      return;
    }
    if (journey && !leg && placeKey(journey.to) !== placeKey({ kind: "station", id: here })) {
      void this.walkOn(journey.to);
      return;
    }
    if (journey && !leg) endJourney();
    const found = neighbourhoodFor({ place: { kind: "station", id: here } });
    const index = found?.hood.doors.findIndex((d) => d.target === "station") ?? -1;
    this.leave("street", {
      place: { kind: "station", id: here },
      ...(index >= 0 ? { door: index } : {}),
    } satisfies StreetData);
  }

  private async walkOn(to: Parameters<typeof travelTo>[0]): Promise<void> {
    this.busy = true;
    const r = await travelTo(to);
    this.busy = false;
    if (!r.ok) {
      this.say("", [metroError(r.error)]);
      return;
    }
    if (to.kind !== "station") endJourney();
    this.leave("map");
  }

  private tryBoard(heading: Heading): void {
    const train = this.trains.find((t) => t.heading === heading);
    if (!train || !canBoard(train.phase)) {
      const line = this.line;
      const call = line ? nextTrains(line, this.sd.stationId, heading, metroMoment(), 1)[0] : undefined;
      this.say("", [
        call
          ? `Train abhi nahi hai. Agli ${Math.max(1, Math.ceil(call.inMinutes))} min mein. Peeli line ke peeche raho!`
          : "Aaj ki seva samaapt. Is taraf ab koi train nahi.",
      ]);
      return;
    }
    if (!this.metro?.inside) {
      this.say("Guard", ["Arre, gate pe tap kiye bina platform pe kaise? Neeche jao."]);
      return;
    }
    this.aboard = heading;
    this.avatar.setVisible(false);
    const leg = nextLeg(this.sd.stationId, currentJourney());
    if (leg?.kind === "ride" && leg.lineId === this.sd.lineId && leg.heading === heading) {
      this.onBoardChoice({ toStationId: leg.to });
      return;
    }
    this.bridge.emit("metro:alight", { stationId: this.sd.stationId, lineId: this.sd.lineId ?? "", heading });
  }

  private async onBoardChoice(choice: { toStationId: string; premium?: boolean } | null): Promise<void> {
    const heading = this.aboard;
    const line = this.line;
    if (!heading || !line) return;
    if (!choice) {
      this.aboard = null;
      this.avatar.setVisible(true);
      return;
    }
    this.busy = true;
    const r = await rideTrain(line.id, choice.toStationId, choice.premium === true);
    this.busy = false;
    if (!r.ok) {
      this.aboard = null;
      this.avatar.setVisible(true);
      this.say("", [metroError(r.error)]);
      return;
    }
    rememberRide({ lineId: line.id, heading, toStationId: choice.toStationId });
    if (choice.premium)
      toast(
        `Premium coach: recliner, vending machine, panoramic window. ${stationName(choice.toStationId)} tak`,
        "blue",
        "🚇",
      );
    // Doors closing, and the train calls its next stop.
    const next = nextStop(line.stations, this.sd.stationId, heading);
    if (next) announce(nextStationCall(next, [line.id], heading));
    else toast(`${stationName(choice.toStationId)} tak`, "blue", "🚇");
    // Doors close and the train pulls out with the Player, then the map shows the ride.
    const train = this.trains.find((t) => t.heading === heading);
    if (train) {
      for (const d of train.doors) this.tweens.add({ targets: d, scaleX: 1, alpha: 1, duration: 300 });
      this.tweens.add({
        targets: train.body,
        x: TILE + (heading === "up" ? -1 : 1) * this.hood.width * TILE,
        delay: 450,
        duration: 1300,
        ease: "Quad.easeIn",
        onComplete: () => this.leave("map"),
      });
    } else this.leave("map");
  }
}
