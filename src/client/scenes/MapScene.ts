import Phaser from "phaser";
import { correctedNow, realToGame } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { HOME, type LocationView, type Place, placeKey, planTrip } from "../../shared/travel";
import type { Bridge, TravelChoice } from "../bridge";
import { type Point, pointAlong } from "../game/interpolate";
import { placeName, placePoint } from "../game/places";
import { fetchLife, fetchLocation } from "../net/api";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

const network = metroNetwork(ncrMap);
const stationById = new Map(ncrMap.stations.map((s) => [s.id, s]));
const lineById = new Map(ncrMap.lines.map((l) => [l.id, l]));
const interchangeIds = new Set(
  ncrMap.stations.filter((s) => ncrMap.lines.filter((l) => l.stations.includes(s.id)).length > 1).map((s) => s.id),
);

const COLOURS = {
  background: 0x10131f,
  station: 0xf4f1de,
  stationOutline: 0x1b1b2f,
  hub: 0xf4a261,
  home: 0xf4d35e,
  route: 0xffffff,
  you: 0x57d8f0,
};
/** Clicks within this many screen px of a station or hub pick it. */
const PICK_RADIUS = 12;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 6;

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function clockLabel(realMs: number): string {
  const t = realToGame(realMs);
  return `${pad(t.hour)}:${pad(t.minute)}, ${t.day} ${MONTHS[t.month - 1]} ${t.year}`;
}

/**
 * The stylised NCR Map (ADR 0002): metro lines, stations, work hubs and the
 * Player's Home, drawn from the map data. Pick a place to see the trip there;
 * the UI's travel panel confirms it. While travelling, the Player's marker moves
 * along the route by the World Clock, and on arrival they go inside.
 */
export class MapScene extends Phaser.Scene {
  private bridge!: Bridge;
  private homeAreaId: string | null = null;
  private location: LocationView | null = null;
  private offset = 0;
  /** Map grid units to world px at zoom 1. */
  private baseScale = 1;
  private zoom = 1;
  private layer!: Phaser.GameObjects.Container;
  private routeGraphics!: Phaser.GameObjects.Graphics;
  private you!: Phaser.GameObjects.Arc;
  private status!: Phaser.GameObjects.Text;
  private tooltip!: Phaser.GameObjects.Text;
  private selected: Place | null = null;
  /** World points of the current trip's path, for moving the marker. */
  private tripPath: Point[] = [];
  private dragFrom: { x: number; y: number; scrollX: number; scrollY: number } | null = null;
  private dragged = false;

  constructor() {
    super("map");
  }

  create(): void {
    this.bridge = this.registry.get("bridge") as Bridge;
    this.bridge.emit("scene:changed", this.scene.key);
    this.cameras.main.setBackgroundColor(COLOURS.background);
    this.selected = null;
    this.location = null;
    this.tripPath = [];
    this.zoom = 1;

    this.layer = this.add.container(0, 0);
    this.routeGraphics = this.add.graphics().setDepth(5);
    this.you = this.add.circle(0, 0, 6, COLOURS.you).setStrokeStyle(2, 0x1b1b2f).setDepth(8).setVisible(false);
    this.tweens.add({ targets: this.you, scale: 1.4, yoyo: true, repeat: -1, duration: 600 });

    // Status sits bottom-left, clear of the sign-in and Life panels along the top.
    this.status = this.fixedText(0, 0, "Loading the NCR Map…", 14).setOrigin(0, 1);
    const hint = this.fixedText(0, 0, "Click a hub or station to travel · drag to pan · scroll to zoom", 11)
      .setColor("#a9b0c3")
      .setOrigin(0, 1);
    this.tooltip = this.fixedText(0, 0, "", 12).setBackgroundColor("#2b2d42").setPadding(4, 2).setVisible(false);
    const credit = this.fixedText(0, 0, "© OpenStreetMap contributors", 10).setColor("#7d8597").setOrigin(1, 1);
    const placeCredit = () => {
      credit.setPosition(this.scale.width - 8, this.scale.height - 8);
      hint.setPosition(12, this.scale.height - 8);
      this.status.setPosition(12, this.scale.height - 26);
    };
    placeCredit();

    this.fit();
    this.draw();

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    const onResize = () => {
      placeCredit();
      this.fit();
      this.draw();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);

    const offs = [
      this.bridge.on("travel:started", (view) => this.setLocation(view, this.offset)),
      this.bridge.on("map:enter", (place) => this.enter(place)),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of offs) off();
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
      this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
      this.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
      this.input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    });

    this.loadPlayer().catch(() => this.status.setText("Could not load where you are. Showing the map only."));
  }

  update(): void {
    const view = this.location;
    if (!view) return;
    const now = correctedNow(this.offset, Date.now());
    const trip = view.trip;
    if (!trip) {
      this.status.setText(`You are at ${placeName(view.place, this.homeAreaId)} · ${clockLabel(now)}`);
      return;
    }
    if (now >= trip.arrivesAt) {
      this.enter(trip.to);
      return;
    }
    const progress = (now - trip.departsAt) / Math.max(1, trip.arrivesAt - trip.departsAt);
    const p = pointAlong(this.tripPath, progress);
    this.you.setPosition(p.x, p.y).setVisible(true);
    this.status.setText(
      `In transit to ${placeName(trip.to, this.homeAreaId)} · arrives ${clockLabel(trip.arrivesAt).split(",")[0]} · now ${clockLabel(now)}`,
    );
  }

  private async loadPlayer(): Promise<void> {
    const [life, located] = await Promise.all([fetchLife(), fetchLocation()]);
    this.homeAreaId = life?.areaId ?? null;
    if (!life || !located) {
      this.status.setText("Sign in and start a Life to travel.");
      this.draw();
      return;
    }
    this.setLocation(located.location, located.offset);
    this.draw();
  }

  private setLocation(view: LocationView, offset: number): void {
    this.location = view;
    this.offset = offset;
    this.selected = null;
    this.refreshPlayer();
  }

  /** Recomputes the trip path at the current zoom and redraws the route and the Player's marker. */
  private refreshPlayer(): void {
    const trip = this.location?.trip;
    this.tripPath = trip ? this.previewPath(trip.from, trip.to) : [];
    this.drawRoute();
    this.placeYou();
  }

  /** Go to a place: Home itself, or out into the street of a hub or station. */
  private enter(place: Place): void {
    if (place.kind === "home") goTo(this, "home");
    else goTo(this, "street", { place } satisfies StreetData);
  }

  // ---- Drawing ----

  private fixedText(x: number, y: number, text: string, size: number): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: "system-ui, sans-serif", fontSize: `${size}px`, color: "#f4f1de" })
      .setScrollFactor(0)
      .setDepth(20);
  }

  private project(p: Point): Point {
    const s = this.baseScale * this.zoom;
    return { x: p.x * s, y: p.y * s };
  }

  /** Scale the map so every station fits the screen, and centre the camera on it. */
  private fit(): void {
    const xs = ncrMap.stations.map((s) => s.x);
    const ys = ncrMap.stations.map((s) => s.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const margin = 60;
    this.baseScale = Math.min(
      (this.scale.width - margin * 2) / (maxX - minX),
      (this.scale.height - margin * 2) / (maxY - minY),
    );
    const s = this.baseScale * this.zoom;
    this.cameras.main.centerOn(((minX + maxX) / 2) * s, ((minY + maxY) / 2) * s);
  }

  private draw(): void {
    this.layer.removeAll(true);
    const s = this.baseScale * this.zoom;
    const g = this.add.graphics();
    this.layer.add(g);

    for (const city of ncrMap.cities) {
      const p = this.project(city);
      const label = this.add
        .text(p.x, p.y, city.name.toUpperCase(), {
          fontFamily: "system-ui, sans-serif",
          fontSize: `${Math.round(Math.max(14, 22 * this.zoom))}px`,
          color: "#22273a",
          fontStyle: "bold",
        })
        .setOrigin(0.5);
      this.layer.add(label);
    }

    const lineWidth = Math.max(2, Math.min(6, 1.2 * s));
    for (const line of ncrMap.lines) {
      g.lineStyle(lineWidth, Phaser.Display.Color.HexStringToColor(line.colour).color, 1);
      g.beginPath();
      line.stations.forEach((id, i) => {
        const st = stationById.get(id);
        if (!st) return;
        const p = this.project(st);
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      });
      g.strokePath();
    }
    for (const link of ncrMap.walkingLinks) {
      const a = stationById.get(link.from);
      const b = stationById.get(link.to);
      if (!a || !b) continue;
      const p = this.project(a);
      const q = this.project(b);
      g.lineStyle(1, 0xa9b0c3, 1).lineBetween(p.x, p.y, q.x, q.y);
    }

    const r = Math.max(1.5, Math.min(5, 0.9 * s));
    for (const st of ncrMap.stations) {
      const p = this.project(st);
      const big = interchangeIds.has(st.id);
      g.fillStyle(COLOURS.station, 1).fillCircle(p.x, p.y, big ? r * 1.6 : r);
      if (big) g.lineStyle(1, COLOURS.stationOutline, 1).strokeCircle(p.x, p.y, r * 1.6);
    }

    const hubSize = Math.max(6, Math.min(12, 2.2 * s));
    for (const hub of ncrMap.hubs) {
      const p = this.project(hub);
      g.fillStyle(COLOURS.hub, 1).fillRect(p.x - hubSize / 2, p.y - hubSize / 2, hubSize, hubSize);
      g.lineStyle(1, COLOURS.stationOutline, 1).strokeRect(p.x - hubSize / 2, p.y - hubSize / 2, hubSize, hubSize);
      if (this.zoom >= 1.5) {
        const label = this.add
          .text(p.x + hubSize, p.y, hub.name, {
            fontFamily: "system-ui, sans-serif",
            fontSize: "11px",
            color: "#f4a261",
          })
          .setOrigin(0, 0.5);
        this.layer.add(label);
      }
    }

    const home = placePoint(HOME, this.homeAreaId);
    if (home) {
      const p = this.project(home);
      const h = hubSize + 2;
      g.fillStyle(COLOURS.home, 1).fillTriangle(p.x - h / 2 - 2, p.y, p.x + h / 2 + 2, p.y, p.x, p.y - h / 2 - 2);
      g.fillRect(p.x - h / 2, p.y, h, h * 0.7);
      g.lineStyle(1, COLOURS.stationOutline, 1).strokeRect(p.x - h / 2, p.y, h, h * 0.7);
      const label = this.add
        .text(p.x, p.y + h, "Home", { fontFamily: "system-ui, sans-serif", fontSize: "11px", color: "#f4d35e" })
        .setOrigin(0.5, 0);
      this.layer.add(label);
    }

    this.refreshPlayer();
  }

  /** Highlights the trip in progress, or else the trip to the selected place. */
  private drawRoute(): void {
    const g = this.routeGraphics;
    g.clear();
    let points = this.tripPath;
    if (points.length === 0 && this.selected && this.location && this.homeAreaId) {
      points = this.previewPath(this.location.place, this.selected);
    }
    if (points.length < 2) return;
    g.lineStyle(Math.max(3, 2 * this.baseScale * this.zoom), COLOURS.route, 0.85);
    g.strokePoints(points as Phaser.Math.Vector2[], false);
  }

  private previewPath(from: Place, to: Place): Point[] {
    if (!this.homeAreaId) return [];
    const plan = planTrip(ncrMap, network, this.homeAreaId, from, to);
    const out: Point[] = [];
    const a = placePoint(from, this.homeAreaId);
    if (a) out.push(a);
    if (typeof plan !== "string") {
      for (const leg of plan.route.legs) {
        const ids = leg.kind === "ride" ? leg.stationIds : [leg.fromStationId, leg.toStationId];
        for (const id of ids) {
          const st = stationById.get(id);
          if (st) out.push(st);
        }
      }
    }
    const b = placePoint(to, this.homeAreaId);
    if (b) out.push(b);
    return out.map((p) => this.project(p));
  }

  private placeYou(): void {
    const view = this.location;
    if (!view || view.trip) return;
    const p = placePoint(view.place, this.homeAreaId);
    if (!p) return;
    const w = this.project(p);
    this.you.setPosition(w.x, w.y).setVisible(true);
  }

  // ---- Input ----

  /** The station, hub or Home nearest a screen point, if close enough. */
  private pick(screenX: number, screenY: number): Place | null {
    const world = this.cameras.main.getWorldPoint(screenX, screenY);
    let best: { place: Place; d: number } | null = null;
    const consider = (place: Place, p: Point | null, bonus = 0) => {
      if (!p) return;
      const w = this.project(p);
      const d = Math.hypot(w.x - world.x, w.y - world.y) - bonus;
      if (d <= PICK_RADIUS && (!best || d < best.d)) best = { place, d };
    };
    // Hubs and Home win over a station at the same spot.
    for (const st of ncrMap.stations) consider({ kind: "station", id: st.id }, st);
    for (const hub of ncrMap.hubs) consider({ kind: "hub", id: hub.id }, hub, 4);
    consider(HOME, placePoint(HOME, this.homeAreaId), 4);
    return (best as { place: Place } | null)?.place ?? null;
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const cam = this.cameras.main;
    this.dragFrom = { x: pointer.x, y: pointer.y, scrollX: cam.scrollX, scrollY: cam.scrollY };
    this.dragged = false;
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (this.dragFrom && pointer.isDown) {
      const dx = pointer.x - this.dragFrom.x;
      const dy = pointer.y - this.dragFrom.y;
      if (Math.hypot(dx, dy) > 5) this.dragged = true;
      if (this.dragged) {
        this.cameras.main.setScroll(this.dragFrom.scrollX - dx, this.dragFrom.scrollY - dy);
        this.tooltip.setVisible(false);
        return;
      }
    }
    const place = this.pick(pointer.x, pointer.y);
    if (!place) {
      this.tooltip.setVisible(false);
      return;
    }
    this.tooltip
      .setText(placeName(place, this.homeAreaId))
      .setPosition(pointer.x + 12, pointer.y + 12)
      .setVisible(true);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    const wasDrag = this.dragged;
    this.dragFrom = null;
    this.dragged = false;
    if (wasDrag) return;
    const place = this.pick(pointer.x, pointer.y);
    if (place) this.select(place);
  }

  private onWheel(pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    const cam = this.cameras.main;
    const before = cam.getWorldPoint(pointer.x, pointer.y);
    const old = this.zoom;
    this.zoom = Phaser.Math.Clamp(this.zoom * (dy > 0 ? 0.85 : 1.18), MIN_ZOOM, MAX_ZOOM);
    const k = this.zoom / old;
    // Keep the point under the cursor fixed while zooming.
    cam.setScroll(cam.scrollX + before.x * (k - 1), cam.scrollY + before.y * (k - 1));
    this.draw();
  }

  private select(place: Place): void {
    this.selected = place;
    this.drawRoute();
    const view = this.location;
    const here = !!view && !view.trip && placeKey(view.place) === placeKey(place);
    let plan: TravelChoice["plan"] = null;
    if (view && !view.trip && !here && this.homeAreaId) {
      const p = planTrip(ncrMap, network, this.homeAreaId, view.place, place);
      if (typeof p !== "string") {
        const lineNames = p.route.legs.flatMap((l) =>
          l.kind === "ride" ? [lineById.get(l.lineId)?.name ?? l.lineId] : [],
        );
        plan = {
          fare: p.fare,
          minutes: p.minutes,
          interchanges: p.route.interchanges,
          hops: p.route.hops,
          lineNames,
        };
      }
    }
    this.bridge.emit("map:select", { place, name: placeName(place, this.homeAreaId), here, plan });
  }
}
