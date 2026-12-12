import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { correctedNow } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { HOME, type LocationView, type Place, placeKey } from "../../shared/travel";
import { outletsFor } from "../../shared/world/outlets";
import { announce } from "../audio";
import type { Announcement } from "../audio/announce";
import type { Bridge } from "../bridge";
import { UI_BOTTOM, UI_TOP } from "../game/constants";
import { placeName, placePoint, STATION_SUFFIX } from "../game/places";
import { worldHour } from "../game/world-hour";
import { burst, PALETTE, reducedMotion } from "../juice";
import {
  approach,
  type Camera,
  clampScale,
  clampToBox,
  fitBox,
  fitBoxUpTo,
  frame,
  homeMarkPx,
  landmarkMarkPx,
  screenToWorld,
  settled,
  sizeStep,
  sizes,
  tierWithHysteresis,
  type Viewport,
  worldToScreen,
  zoomAt,
} from "../map/camera";
import { buildChoice } from "../map/choice";
import { placeCity } from "../map/cities";
import { nightness } from "../map/daynight";
import { bounds, type Point, polyline, seeded } from "../map/geometry";
import { bucketScale, type LabelItem, labelBucket, placeLabels } from "../map/labels";
import { type BoardModel, buildBoard } from "../map/model";
import { pickNearest } from "../map/pick";
import { along, type RouteShape, routeShape } from "../map/route";
import { loadVisited, markVisited } from "../map/visited";
import { rideCall } from "../metro/calls";
import { fetchLife, fetchLocation } from "../net/api";
import { toast } from "../toasts";
import { LandmarkArt } from "./map-icons";
import "./MapBoard.css";

const network = metroNetwork(ncrMap);
let cachedBoard: BoardModel | null = null;
/** The static board, built once on first use. */
function getBoard(): BoardModel {
  cachedBoard ??= buildBoard(ncrMap);
  return cachedBoard;
}

const NS = "http://www.w3.org/2000/svg";
/** Screen px of the trip sheet above the tab bar, so framing keeps both ends of a trip in view. */
const SHEET_PX = 300;
/** Screen px round a tap that still picks a place. */
const TAP_PX = 22;
/** How long a hand-dragged camera stays put before it follows the train again. */
const FOLLOW_PAUSE_MS = 3500;

type Live = {
  cam: Camera;
  tgt: Camera;
  fit: number;
  vp: Viewport;
  applied: Camera | null;
  appliedSize: number;
  pointers: Map<number, Point>;
  drag: { start: Point; cam: Camera; moved: boolean } | null;
  pinch: { dist: number; cam: Camera; mid: Point } | null;
  followPausedUntil: number;
  ride: { key: string; shape: RouteShape; hopped: number; puffAt: number; arrived: boolean } | null;
  last: number;
  /** The label tier shown (0 cities, 1 and 2 more names), kept with hysteresis. */
  tier: 0 | 1 | 2;
  /** The zoom bucket the labels were last laid out for (NaN: lay them out again). */
  labelBucket: number;
};

/**
 * Room the trip sheet takes off the bottom of the board, in px: measured once it is up (it is
 * often taller than SHEET_PX, and on a phone half the screen), so the picked trip framed above it
 * is not hidden behind it. Its spring-up transform is left out.
 */
function sheetBottom(board: HTMLElement | null): number {
  const panel = document.querySelector<HTMLElement>("#ui .travel-panel");
  const parent = panel?.offsetParent?.getBoundingClientRect();
  if (!panel || !parent || !board) return UI_BOTTOM + SHEET_PX;
  const top = parent.bottom - (Number.parseFloat(getComputedStyle(panel).bottom) || 0) - panel.offsetHeight;
  return Math.max(UI_BOTTOM, board.getBoundingClientRect().bottom - top + 12);
}

let cachedPins: Point[] | null = null;
/** Every station and hub pin, kept clear of labels. */
function pinPoints(): Point[] {
  cachedPins ??= [...getBoard().stations, ...getBoard().hubs];
  return cachedPins;
}

function placeOf(p: Place, homeAreaId: string | null): Point | null {
  return placePoint(p, homeAreaId);
}

/**
 * The NCR Map as a floating diorama: city islands over a dusk sea, the Yamuna, thick metro
 * lines in their real colours, station pins, landmarks and ambient life. Tap a place to plan
 * a trip (the trip sheet confirms it); while travelling a train runs the real route by the
 * World Clock, and on arrival the map celebrates and goes into the place.
 */
export function MapBoard({ bridge }: { bridge: Bridge }) {
  const board = getBoard();
  const reduce = useMemo(() => reducedMotion(), []);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const camG = useRef<SVGGElement>(null);
  const fx = useRef<SVGGElement>(null);
  const train = useRef<SVGGElement>(null);
  const trainFlip = useRef<SVGGElement>(null);
  const stripe = useRef<SVGRectElement>(null);
  const routeEl = useRef<SVGPathElement>(null);
  const stamp = useRef<HTMLDivElement>(null);

  const [homeAreaId, setHomeAreaId] = useState<string | null>(null);
  const [view, setView] = useState<LocationView | null>(null);
  const [status, setStatus] = useState("Loading the NCR Map…");
  const [visited, setVisited] = useState<Set<string>>(() => loadVisited());
  const [revealing, setRevealing] = useState<string | null>(null);
  const [selected, setSelected] = useState<Place | null>(null);
  const [stampName, setStampName] = useState("");

  const offset = useRef(0);
  const viewRef = useRef<LocationView | null>(null);
  viewRef.current = view;
  const homeRef = useRef<string | null>(null);
  homeRef.current = homeAreaId;
  const visitedRef = useRef(visited);
  visitedRef.current = visited;
  const selectedRef = useRef("");
  selectedRef.current = selected ? placeKey(selected) : "";
  // Re-lay the labels when fog lifts, the Player moves or picks a place.
  useEffect(() => {
    live.current.labelBucket = Number.NaN;
    live.current.applied = null;
  }, [visited, view, selected]);

  const live = useRef<Live>({
    cam: { x: 500, y: 400, s: 1 },
    tgt: { x: 500, y: 400, s: 1 },
    fit: 1,
    vp: { w: 1, h: 1, top: UI_TOP, bottom: UI_BOTTOM },
    applied: null,
    appliedSize: 0,
    pointers: new Map(),
    drag: null,
    pinch: null,
    followPausedUntil: 0,
    ride: null,
    last: 0,
    tier: 0,
    labelBucket: Number.NaN,
  });

  // ---- Loading the Player ----
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchLife(), fetchLocation()])
      .then(([life, located]) => {
        if (cancelled) return;
        if (!life || !located) {
          setStatus("Sign in and start a Life to travel.");
          return;
        }
        offset.current = located.offset;
        setHomeAreaId(life.areaId);
        setView(located.location);
        setStatus("");
        const v = located.location;
        const standing = v.trip ? v.trip.from : v.place;
        markVisited([
          placeCity(ncrMap, board.stationCity, HOME, life.areaId),
          placeCity(ncrMap, board.stationCity, standing, life.areaId),
        ]);
        setVisited(loadVisited());
        const p = placeOf(v.place, life.areaId);
        if (p && !v.trip) flyTo(frame(p, live.current.fit * 2.4, viewport(false)));
      })
      .catch(() => !cancelled && setStatus("Could not load where you are. Showing the map only."));
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- Bridge ----
  useEffect(() => {
    const offs = [
      bridge.on("travel:started", (v) => {
        setSelected(null);
        setView(v);
      }),
      bridge.on("map:deselect", () => setSelected(null)),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [bridge]);

  // ---- Day and night from the World Clock ----
  useEffect(() => {
    const paint = () => root.current?.style.setProperty("--n", String(nightness(worldHour())));
    paint();
    const id = setInterval(paint, 5_000);
    return () => clearInterval(id);
  }, []);

  // ---- Camera, ride and resize loop ----
  function viewport(sheet: boolean): Viewport {
    const el = root.current;
    return {
      w: el?.clientWidth || innerWidth,
      h: el?.clientHeight || innerHeight,
      top: UI_TOP,
      bottom: sheet ? sheetBottom(el) : UI_BOTTOM,
    };
  }

  function flyTo(target: Camera) {
    const L = live.current;
    L.tgt = clampToBox({ ...target, s: clampScale(target.s, L.fit) }, board.box);
    if (reduce) L.cam = { ...L.tgt };
  }

  function apply() {
    const L = live.current;
    const g = camG.current;
    const s0 = svg.current;
    if (!g || !s0) return;
    const c = L.cam;
    if (L.applied && settled(L.applied, c)) return;
    L.applied = { ...c };
    g.setAttribute("transform", `translate(${L.vp.w / 2 - c.x * c.s} ${L.vp.h / 2 - c.y * c.s}) scale(${c.s})`);
    const step = sizeStep(c.s);
    if (step !== L.appliedSize) {
      L.appliedSize = step;
      const z = sizes(step);
      const st = s0.style;
      st.setProperty("--pin", z.pin.toFixed(4));
      st.setProperty("--ls", z.label.toFixed(4));
      st.setProperty("--lw", z.line.toFixed(3));
      st.setProperty("--lm", z.landmark.toFixed(3));
      st.setProperty("--cl", z.city.toFixed(3));
      const tier = tierWithHysteresis(c.s, L.tier);
      if (tier !== L.tier || !s0.classList.contains(`tier${tier}`)) {
        L.tier = tier;
        s0.setAttribute("class", `mb-svg tier${tier}`);
      }
    }
    // Names are re-placed once a zoom comes to rest, not on its way: placing them restyles the
    // board, and doing it mid-zoom dropped frames.
    const zooming = !!L.pinch || Math.abs(c.s / L.tgt.s - 1) > 0.01;
    const bucket = labelBucket(c.s);
    if (!zooming && bucket !== L.labelBucket) {
      L.labelBucket = bucket;
      layoutLabels(bucketScale(bucket));
    }
  }

  /**
   * Shows the names that fit at this zoom without touching (see map/labels): where the Player
   * is and the picked place first, then interchanges and hubs, then the rest. Names in cities
   * still under fog stay hidden.
   */
  function layoutLabels(scale: number) {
    const el = svg.current;
    if (!el) return;
    const nodes = el.querySelectorAll<SVGGElement>("[data-lab]");
    const v = viewRef.current;
    const fogged = (cityId: string) => !!v && !visitedRef.current.has(cityId);
    const hereKey = v && !v.trip ? placeKey(v.place) : "";
    const selKey = selectedRef.current;
    const items: LabelItem[] = [];
    for (const st of board.stations) {
      if (fogged(st.cityId)) continue;
      const key = `station:${st.id}`;
      const lines = ncrMap.lines.filter((l) => l.stations.includes(st.id)).length;
      const priority = (key === hereKey ? 100 : 0) + (key === selKey ? 90 : 0) + (st.interchange ? 10 + lines : 1);
      items.push({ id: key, x: st.x, y: st.y, text: st.name, priority });
    }
    for (const h of board.hubs) {
      if (fogged(h.cityId) || board.stations.some((st) => st.name === h.name)) continue;
      const key = `hub:${h.id}`;
      const priority = (key === hereKey ? 100 : 0) + (key === selKey ? 90 : 0) + 8;
      items.push({ id: key, x: h.x, y: h.y, text: h.name, priority });
    }
    const homeAt = placeOf(HOME, homeRef.current);
    // Names keep off the Home pin and the landmark art (Seva Teerth never sits on the Kartavya Path arch).
    const lm = landmarkMarkPx(scale);
    const keepOut = [
      ...(homeAt ? [{ ...homeAt, ...homeMarkPx(scale) }] : []),
      ...board.landmarks.map((l) => ({ x: l.x, y: l.y, ...lm })),
    ];
    const placed = placeLabels(items, scale, pinPoints(), keepOut);
    for (const node of nodes) {
      const spot = placed.get(node.dataset.lab ?? "");
      const text = node.firstElementChild;
      if (!spot || !text) {
        node.setAttribute("display", "none");
        continue;
      }
      node.removeAttribute("display");
      text.setAttribute("x", String(spot.dx));
      text.setAttribute("y", String(spot.dy));
      text.setAttribute("text-anchor", spot.anchor);
    }
  }

  useEffect(() => {
    const L = live.current;
    const measure = () => {
      L.vp = viewport(false);
      const fit = fitBox(board.box, L.vp, 12);
      L.fit = fit.s;
      return fit;
    };
    const fit = measure();
    // Opening shot: start a little wide and settle onto the whole NCR.
    L.cam = reduce ? { ...fit } : { ...fit, s: fit.s * 0.8 };
    L.tgt = { ...fit };
    apply();
    const onResize = () => {
      origin.current = null;
      const before = L.fit;
      measure();
      L.tgt = { ...L.tgt, s: (L.tgt.s / before) * L.fit };
      L.applied = null;
    };
    addEventListener("resize", onResize);

    let raf = 0;
    const tick = (t: number) => {
      const dt = L.last ? t - L.last : 16;
      L.last = t;
      stepRide(t);
      if (!L.drag && !L.pinch) L.cam = reduce ? { ...L.tgt } : approach(L.cam, L.tgt, dt, 7);
      apply();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", onResize);
    };
  }, []);

  // ---- The ride ----
  const trip = view?.trip ?? null;
  const tripKey = trip ? `${placeKey(trip.from)}>${placeKey(trip.to)}@${trip.departsAt}` : "";
  useEffect(() => {
    const L = live.current;
    if (!trip || !homeAreaId) {
      L.ride = null;
      return;
    }
    const shape = routeShape(ncrMap, network, homeAreaId, trip.from, trip.to, (p) => placeOf(p, homeAreaId));
    if (!shape) {
      L.ride = null;
      return;
    }
    L.ride = { key: tripKey, shape, hopped: -1, puffAt: 0, arrived: false };
    L.followPausedUntil = 0;
    drawRoute(shape.points, false);
    train.current?.setAttribute("opacity", "1");
  }, [tripKey, homeAreaId]);

  function stepRide(t: number) {
    const L = live.current;
    const ride = L.ride;
    const v = viewRef.current;
    if (!ride || ride.arrived || !v?.trip) return;
    const now = correctedNow(offset.current, Date.now());
    const span = Math.max(1, v.trip.arrivesAt - v.trip.departsAt);
    const progress = Math.min(1, Math.max(0, (now - v.trip.departsAt) / span));
    const at = along(ride.shape, progress);
    const flip = Math.abs(at.angle) > 90;
    train.current?.setAttribute(
      "transform",
      `translate(${at.p.x.toFixed(2)} ${at.p.y.toFixed(2)}) rotate(${(flip ? at.angle + 180 : at.angle).toFixed(1)})`,
    );
    trainFlip.current?.setAttribute("transform", flip ? "scale(-1 1)" : "");
    stripe.current?.setAttribute("fill", ride.shape.colours[at.segment] ?? "#ffffff");
    // A hop and a ripple at each station the train reaches. Coming back to the map mid-ride
    // passes several at once: only the latest call is made.
    let call: Announcement | null = null;
    for (const idx of ride.shape.stops) {
      if (idx <= ride.hopped || idx > at.segment || progress >= 1) continue;
      ride.hopped = idx;
      const k = ride.shape.stops.indexOf(idx);
      // Leaving a stop: the train calls the next one if it is the last or an interchange.
      call = k > 0 ? rideCall(ride.shape.stopIds, k) : null;
      if (idx === 0) continue;
      const id = ride.shape.stopIds[k];
      const pin = id ? svg.current?.querySelector(`[data-st="${id}"] .mb-pin`) : null;
      if (pin) replay(pin, "mb-hop");
      const p = ride.shape.points[idx];
      if (p) ripple(p, ride.shape.colours[idx] ?? "#fff");
    }
    if (call) announce(call);
    if (!reduce && t - ride.puffAt > 140) {
      ride.puffAt = t;
      puff(at.p);
    }
    if (t > L.followPausedUntil) flyTo(frame(at.p, Math.max(L.fit * 3.2, Math.min(L.tgt.s, L.fit * 6)), L.vp));
    if (progress >= 1) arrive(ride, at.p);
  }

  function arrive(ride: NonNullable<Live["ride"]>, p: Point) {
    ride.arrived = true;
    const v = viewRef.current;
    const to = v?.trip?.to;
    if (!to) return;
    const colour = ride.shape.colours.findLast((c) => c !== "#FFF6E0") ?? "#ffb703";
    flyTo(frame(p, live.current.fit * 4, live.current.vp));
    const L = live.current;
    const sp = worldToScreen(p, L.cam, L.vp);
    burst(sp, 26, [colour, "#ffd34d", "#ffffff", ...PALETTE]);
    train.current
      ?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 1 : 500, delay: 300, fill: "forwards" })
      .finished.then(() => train.current?.setAttribute("opacity", "0"))
      .catch(() => undefined);
    const home = homeRef.current;
    setStampName(to.kind === "home" ? "Ghar" : placeName(to, home).replace(STATION_SUFFIX, ""));
    stamp.current?.animate(
      [
        { opacity: 0, transform: "translate(-50%, -50%) scale(2.2) rotate(-14deg)" },
        { opacity: 1, transform: "translate(-50%, -50%) scale(0.92) rotate(-6deg)", offset: 0.35 },
        { opacity: 1, transform: "translate(-50%, -50%) scale(1) rotate(-6deg)", offset: 0.5 },
        { opacity: 1, transform: "translate(-50%, -50%) scale(1) rotate(-6deg)", offset: 0.85 },
        { opacity: 0, transform: "translate(-50%, -60%) scale(1) rotate(-6deg)" },
      ],
      { duration: reduce ? 900 : 2000, easing: "cubic-bezier(.3,1.4,.6,1)" },
    );
    const city = placeCity(ncrMap, board.stationCity, to, home);
    const fresh = markVisited([city]);
    let wait = reduce ? 900 : 1900;
    if (fresh.length > 0 && city) {
      wait += reduce ? 300 : 900;
      setTimeout(
        () => {
          setRevealing(city);
          const name = ncrMap.cities.find((c) => c.id === city)?.name ?? city;
          toast(`Naya shehar khula: ${name}!`, "gold", "☁");
          setTimeout(
            () => {
              setVisited(loadVisited());
              setRevealing(null);
            },
            reduce ? 10 : 1400,
          );
        },
        reduce ? 0 : 600,
      );
    }
    setTimeout(() => bridge.emit("map:enter", to), wait);
  }

  // ---- Effects drawn into the board ----
  function replay(el: Element, cls: string) {
    if (reduce) return;
    el.classList.remove(cls);
    void (el as SVGGraphicsElement).getBoundingClientRect();
    el.classList.add(cls);
  }

  function ripple(p: Point, colour: string) {
    const g = fx.current;
    if (!g || reduce) return;
    const s = live.current.cam.s;
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", String(p.x));
    c.setAttribute("cy", String(p.y));
    c.setAttribute("r", String(8 / s));
    c.setAttribute("fill", "none");
    c.setAttribute("stroke", colour);
    c.setAttribute("stroke-width", String(3 / s));
    c.setAttribute("class", "mb-ripple");
    g.appendChild(c);
    c.animate(
      [
        { transform: "scale(.5)", opacity: 1 },
        { transform: "scale(3)", opacity: 0 },
      ],
      {
        duration: 600,
        easing: "ease-out",
      },
    ).finished.finally(() => c.remove());
  }

  function puff(p: Point) {
    const g = fx.current;
    if (!g) return;
    const s = live.current.cam.s;
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", String(p.x));
    c.setAttribute("cy", String(p.y - 3 / s));
    c.setAttribute("r", String(3.5 / s));
    c.setAttribute("fill", "#fff");
    c.setAttribute("class", "mb-ripple");
    g.appendChild(c);
    c.animate(
      [
        { opacity: 0.75, transform: "scale(1)" },
        { opacity: 0, transform: "scale(2.6) translateY(-2px)" },
      ],
      { duration: 700, easing: "ease-out" },
    ).finished.finally(() => c.remove());
  }

  function drawRoute(points: Point[], animate: boolean) {
    const el = routeEl.current;
    if (!el) return;
    if (points.length < 2) {
      el.setAttribute("opacity", "0");
      return;
    }
    el.setAttribute("d", polyline(points));
    el.setAttribute("opacity", "0.95");
    if (animate && !reduce) {
      el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: 600,
        easing: "ease-out",
        fill: "forwards",
      });
    } else {
      el.getAnimations().forEach((a) => {
        a.cancel();
      });
    }
  }

  // Clear the preview when the selection goes, unless a ride is drawing its own route.
  useEffect(() => {
    if (!selected && !live.current.ride) drawRoute([], false);
  }, [selected]);

  // ---- Picking ----
  function select(place: Place, at: Point) {
    const v = viewRef.current;
    const home = homeRef.current;
    setSelected(place);
    ripple(at, "#ffd34d");
    const city = placeCity(ncrMap, board.stationCity, place, home);
    const choice = buildChoice({
      map: ncrMap,
      network,
      place,
      name: placeName(place, home),
      view: v,
      homeAreaId: home,
      outlets: outletsFor,
      newCity: !!v && !!city && !visitedRef.current.has(city),
    });
    bridge.emit("map:select", choice);
    if (v?.trip) return;
    // Frame the trip once the sheet it opened is drawn, to keep it in view above the sheet.
    setTimeout(() => frameChoice(place, at, !!choice.plan), 0);
  }

  function frameChoice(place: Place, at: Point, planned: boolean) {
    const v = viewRef.current;
    const home = homeRef.current;
    const from = v ? placeOf(v.place, home) : null;
    if (v && home && from && planned) {
      const shape = routeShape(ncrMap, network, home, v.place, place, (p) => placeOf(p, home));
      if (shape) drawRoute(shape.points, true);
      const box = bounds(shape?.points ?? [from, at]);
      flyTo(fitBoxUpTo(box, viewport(true), 40, live.current.fit * 3));
    } else {
      drawRoute([], false);
      flyTo(frame(at, Math.max(live.current.tgt.s, live.current.fit * 2.4), viewport(true)));
    }
  }

  const pickables = useMemo(
    () => [
      ...board.stations.map((s) => ({ item: { kind: "station", id: s.id } as Place, x: s.x, y: s.y })),
      ...board.hubs.map((h) => ({ item: { kind: "hub", id: h.id } as Place, x: h.x, y: h.y, bonus: 4 })),
    ],
    [],
  );

  function tap(e: PointerEvent, screen: Point) {
    const L = live.current;
    const lm = (e.target as Element | null)?.closest?.("[data-lm]");
    if (lm) {
      const mark = board.landmarks.find((l) => l.id === lm.getAttribute("data-lm"));
      if (mark) {
        const art = lm.querySelector(".mb-lm-art");
        if (art) replay(art, "mb-squash");
        toast(`${mark.name}: ${mark.fact}`, "pink", "★");
      }
      return;
    }
    const world = screenToWorld(screen, L.cam, L.vp);
    const home = homeRef.current;
    const homeAt = placeOf(HOME, home);
    const cands = homeAt ? [...pickables, { item: HOME, x: homeAt.x, y: homeAt.y, bonus: 6 }] : pickables;
    const place = pickNearest(cands, world, TAP_PX / L.cam.s);
    if (!place) return;
    const at = placeOf(place, home);
    if (at) select(place, at);
  }

  // ---- Pan, pinch and wheel ----
  /**
   * The board's top-left on screen. Read once per gesture, not per move: reading it forces a
   * restyle of the whole board after each camera move, which dropped frames while panning.
   */
  const origin = useRef<Point | null>(null);
  function measureOrigin(): Point {
    const r = root.current?.getBoundingClientRect();
    origin.current = { x: r?.left ?? 0, y: r?.top ?? 0 };
    return origin.current;
  }

  function local(e: PointerEvent | WheelEvent): Point {
    const o = origin.current ?? measureOrigin();
    return { x: e.clientX - o.x, y: e.clientY - o.y };
  }

  function onPointerDown(e: PointerEvent) {
    const L = live.current;
    if (L.pointers.size === 0) measureOrigin();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    L.pointers.set(e.pointerId, local(e));
    if (L.pointers.size === 1) {
      L.drag = { start: local(e), cam: { ...L.cam }, moved: false };
    } else if (L.pointers.size === 2) {
      const [a, b] = [...L.pointers.values()] as [Point, Point];
      L.drag = null;
      L.pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        cam: { ...L.cam },
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    }
  }

  function onPointerMove(e: PointerEvent) {
    const L = live.current;
    if (!L.pointers.has(e.pointerId)) return;
    const p = local(e);
    L.pointers.set(e.pointerId, p);
    if (L.pinch && L.pointers.size >= 2) {
      const [a, b] = [...L.pointers.values()] as [Point, Point];
      const k = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, L.pinch.dist);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const zoomed = zoomAt(L.pinch.cam, k, L.pinch.mid, L.vp, L.fit);
      const panned = {
        ...zoomed,
        x: zoomed.x - (mid.x - L.pinch.mid.x) / zoomed.s,
        y: zoomed.y - (mid.y - L.pinch.mid.y) / zoomed.s,
      };
      L.cam = clampToBox(panned, board.box);
      L.tgt = { ...L.cam };
      L.followPausedUntil = performance.now() + FOLLOW_PAUSE_MS;
      return;
    }
    const d = L.drag;
    if (!d) return;
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    L.cam = clampToBox({ ...d.cam, x: d.cam.x - dx / d.cam.s, y: d.cam.y - dy / d.cam.s }, board.box);
    L.tgt = { ...L.cam };
    L.followPausedUntil = performance.now() + FOLLOW_PAUSE_MS;
  }

  function onPointerUp(e: PointerEvent) {
    const L = live.current;
    const d = L.drag;
    L.pointers.delete(e.pointerId);
    if (L.pinch) {
      if (L.pointers.size < 2) {
        L.pinch = null;
        // Lay the names out for where the pinch stopped.
        L.applied = null;
      }
      L.drag = null;
      return;
    }
    L.drag = null;
    if (d && !d.moved && e.type === "pointerup") tap(e, local(e));
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const L = live.current;
    const factor = Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.02 : 0.004));
    flyTo(zoomAt(L.tgt, factor, local(e), L.vp, L.fit));
    L.followPausedUntil = performance.now() + FOLLOW_PAUSE_MS;
  }

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // Wheel must be non-passive to stop the page zooming.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function recentre() {
    const v = viewRef.current;
    const p = v ? placeOf(v.trip ? v.trip.to : v.place, homeRef.current) : null;
    live.current.followPausedUntil = 0;
    if (p && !v?.trip) flyTo(frame(p, live.current.fit * 2.4, live.current.vp));
    else if (!p) flyTo(fitBox(board.box, live.current.vp, 12));
  }

  // ---- Drawing ----
  const here = view && !view.trip ? placeOf(view.place, homeAreaId) : null;
  const homeAt = placeOf(HOME, homeAreaId);
  const selectedKey = selected ? placeKey(selected) : "";
  const fogOn = !!view;
  const selAt = selected ? placeOf(selected, homeAreaId) : null;

  const staticLayers = useMemo(() => <StaticBoard board={board} reduce={reduce} />, []);

  return (
    <div class="map-board" ref={root} data-reduced={reduce ? "" : undefined}>
      <div class="mb-stars" aria-hidden="true" />
      <svg
        ref={svg}
        class="mb-svg tier0"
        role="application"
        aria-label="NCR metro map. Drag to pan, pinch or scroll to zoom, tap a station to travel."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <linearGradient id="mb-shine" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff" stop-opacity=".7" />
            <stop offset=".45" stop-color="#fff" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g ref={camG}>
          <g class="mb-board">
            {staticLayers}
            <path ref={routeEl} class="mb-route" pathLength={1} opacity={0} d="M0 0" />
            <g class="mb-places">
              {board.hubs.map((h) => (
                <g
                  key={h.id}
                  class={selectedKey === `hub:${h.id}` ? "mb-hub mb-sel" : "mb-hub"}
                  transform={`translate(${h.x} ${h.y})`}
                >
                  <g class="mb-pin">
                    <rect x={-6} y={-5} width={12} height={10} rx={3} class="mb-hub-body" />
                    <path d="M-2.5 -5v-2h5v2" class="mb-hub-handle" />
                  </g>
                </g>
              ))}
              {board.stations.map((s) => (
                <g
                  key={s.id}
                  data-st={s.id}
                  class={selectedKey === `station:${s.id}` ? "mb-st mb-sel" : "mb-st"}
                  transform={`translate(${s.x} ${s.y})`}
                >
                  <g class="mb-pin">
                    {s.interchange ? (
                      <rect x={-6} y={-6} width={12} height={12} rx={4} class="mb-dot mb-dot-x" />
                    ) : (
                      <circle r={5} class="mb-dot" stroke={s.colour} />
                    )}
                  </g>
                </g>
              ))}
              {here && (
                <g transform={`translate(${here.x} ${here.y})`} class="mb-you">
                  <g class="mb-pin">
                    <circle r={9} class="mb-you-ring" />
                  </g>
                </g>
              )}
              {homeAt && (
                <g
                  transform={`translate(${homeAt.x} ${homeAt.y})`}
                  class={selectedKey === "home" ? "mb-home mb-sel" : "mb-home"}
                >
                  <g class="mb-pin mb-home-pin">
                    <path d="M0 0c-5-8-12-12-12-20a12 12 0 0 1 24 0c0 8-7 12-12 20z" />
                    <text y={-15.5} text-anchor="middle">
                      H
                    </text>
                  </g>
                </g>
              )}
            </g>
            {fogOn && (
              // Never over a city already visited: rim puffs of Noida or Faridabad stop at Delhi's coast.
              <clipPath id="mb-fog-clip">
                <path
                  clip-rule="evenodd"
                  d={`M-99999 -99999H99999V99999H-99999Z ${board.islands
                    .filter((i) => visited.has(i.cityId))
                    .map((i) => i.path)
                    .join(" ")}`}
                />
              </clipPath>
            )}
            {fogOn && (
              <g class="mb-fog" clip-path="url(#mb-fog-clip)">
                {board.islands
                  .filter((i) => !visited.has(i.cityId))
                  .map((i) => (
                    <g key={i.cityId} class={revealing === i.cityId ? "mb-fog-city mb-blow" : "mb-fog-city"}>
                      {/* One opaque cloud shape, faded as a whole, so puffs never stack into blobs. */}
                      <g class="mb-fog-bank">
                        <path d={i.path} class="mb-fog-fill" />
                        {i.fog.map((f, k) => (
                          <circle
                            key={k}
                            cx={f.x}
                            cy={f.y}
                            r={f.r}
                            style={{
                              "--i": String(k % 12),
                              "--dx": `${((f.x - i.centre.x) * 0.5).toFixed(1)}px`,
                              "--dy": `${((f.y - i.centre.y) * 0.5).toFixed(1)}px`,
                            }}
                          />
                        ))}
                      </g>
                      <g transform={`translate(${i.lock.x} ${i.lock.y})`}>
                        <g class="mb-lock">
                          <rect x={-52} y={-13} width={104} height={22} rx={11} />
                          <text text-anchor="middle" y={3}>
                            🔒 Abhi nahi gaye
                          </text>
                        </g>
                      </g>
                    </g>
                  ))}
              </g>
            )}
            {/* Names above the fog: only visited cities' show, and a border station's name may reach over the strait. */}
            <Labels board={board} homeAt={homeAt} />
            {selAt && (
              // A target ring above the fog, so a pick in an unvisited city still shows.
              <g transform={`translate(${selAt.x} ${selAt.y})`} class="mb-target">
                <g class="mb-pin">
                  <circle r={9} />
                </g>
              </g>
            )}
            <g ref={fx} class="mb-fx" />
            <g ref={train} class="mb-train" opacity={0}>
              <g ref={trainFlip}>
                <g class="mb-train-body">
                  <rect x={-15} y={-8} width={30} height={16} rx={7} fill="#e2e8f0" stroke="#000" stroke-width={2.5} />
                  <rect ref={stripe} x={-14} y={2} width={28} height={4} fill="#1E5BC6" />
                  <rect x={-9} y={-4} width={6} height={5} rx={1.5} fill="#26365e" />
                  <rect x={1} y={-4} width={6} height={5} rx={1.5} fill="#26365e" />
                  <rect x={9} y={-4} width={4} height={5} rx={1.5} fill="#ffd96b" />
                </g>
              </g>
            </g>
          </g>
          {!reduce && <Clouds />}
        </g>
      </svg>
      {status && <p class="mb-status">{status}</p>}
      <button type="button" class="mb-recentre" aria-label="Back to where you are" onClick={recentre}>
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 3 10h2.5v9h5v-6h3v6h5v-9H21z" fill="#3b2400" />
        </svg>
      </button>
      <div class="mb-stamp" ref={stamp} aria-live="polite">
        <b>Pahunch gaye!</b>
        {stampName && <span>{stampName}</span>}
      </div>
      <p class="mb-credit">© OpenStreetMap contributors</p>
    </div>
  );
}

/** Islands, river, lines, landmarks and ambient life: drawn once, never re-rendered. */
function StaticBoard({ board, reduce }: { board: BoardModel; reduce: boolean }) {
  const rnd = seeded(11);
  return (
    <>
      <g class="mb-isles">
        {board.islands.map((i) => (
          <g key={i.cityId} class="mb-isle">
            <path d={i.path} class="mb-isle-edge2" transform="translate(0 9)" />
            <path d={i.path} class="mb-isle-edge" transform="translate(0 5)" />
            <path d={i.path} class="mb-isle-top" />
            <path d={i.path} class="mb-isle-shine" />
            {i.trees.map((t, k) => (
              <circle key={k} cx={t.x} cy={t.y} r={t.r} class="mb-tree" />
            ))}
            <g transform={`translate(${i.label.x} ${i.label.y})`}>
              <text class="mb-city" text-anchor="middle">
                {i.name.toUpperCase()}
              </text>
            </g>
          </g>
        ))}
      </g>
      <path id="mb-river" d={board.river} class="mb-river" />
      {!reduce &&
        [0, 1, 2, 3].map((k) => (
          <g key={k} class="mb-amb">
            <animateMotion
              dur={`${40 + k * 9}s`}
              repeatCount="indefinite"
              begin={`${-k * 13}s`}
              keyPoints={k % 2 ? "1;0" : "0;1"}
              keyTimes="0;1"
              calcMode="linear"
            >
              <mpath href="#mb-river" />
            </animateMotion>
            <g class="mb-amb-art">
              <path d="M-7 0h14l-3 4h-8z" fill="#7b4526" />
              <path d="M0 -10v9h6z" fill="#fff" />
            </g>
          </g>
        ))}
      <g class="mb-lines">
        {board.lines.map((l) => (
          <path key={l.id} d={l.d} class="mb-casing" />
        ))}
        {board.lines.map((l) => (
          <path key={l.id} id={`mb-line-${l.id}`} d={l.d} class="mb-line" stroke={l.colour} />
        ))}
      </g>
      {!reduce && (
        <g class="mb-ambient">
          {board.lines
            .filter((l) => l.length > 60)
            .map((l) => (
              <g key={l.id} class="mb-amb">
                <animateMotion
                  dur={`${Math.round(l.length / 9)}s`}
                  repeatCount="indefinite"
                  rotate="auto"
                  keyPoints="0;1;0"
                  keyTimes="0;0.5;1"
                  calcMode="linear"
                  begin={`${-Math.round(rnd() * 40)}s`}
                >
                  <mpath href={`#mb-line-${l.id}`} />
                </animateMotion>
                <g class="mb-amb-art">
                  <rect x={-7} y={-3.5} width={14} height={7} rx={3.5} fill="#fff" stroke={l.colour} stroke-width={2} />
                </g>
              </g>
            ))}
          {(
            [
              [520, 170, "#ff4f8b"],
              [640, 330, "#ffb300"],
              [350, 250, "#3ad29f"],
              [280, 470, "#2f8cff"],
              [720, 420, "#ff4f8b"],
            ] as const
          ).map(([x, y, c], k) => (
            <g key={k} transform={`translate(${x} ${y})`}>
              <g class="mb-amb-art">
                <g class="mb-kite" style={{ animationDelay: `${-k * 1.3}s` }}>
                  <path d="M0 -9l7 9-7 9-7-9z" fill={c} stroke="#000" stroke-width={1.2} />
                  <path d="M0 9q-6 12 4 22" fill="none" stroke="#000" stroke-width={0.8} opacity={0.5} />
                </g>
              </g>
            </g>
          ))}
          {(
            [
              [500, 318],
              [510, 312],
              [518, 320],
              [600, 250],
              [610, 244],
            ] as const
          ).map(([x, y], k) => (
            <g key={k} transform={`translate(${x} ${y})`}>
              <g class="mb-amb-art">
                <path
                  d="M-4 0q2-3 4 0q2-3 4 0"
                  fill="none"
                  stroke="#222"
                  stroke-width={1.3}
                  class="mb-bird"
                  style={{ animationDelay: `${-k * 0.17}s` }}
                />
              </g>
            </g>
          ))}
        </g>
      )}
      <g class="mb-malls">
        {board.malls.map((m) => (
          <g key={m.id} transform={`translate(${m.x} ${m.y})`} class={`mb-mall mb-mall-${m.status}`}>
            <title>{m.status === "open" ? m.name : `${m.name} (${m.status})`}</title>
            <g class="mb-mall-scale">
              <path d="M-1.5 -4.5v-1a1.5 1.5 0 0 1 3 0v1" fill="none" stroke="#3b2a20" stroke-width={0.7} />
              <rect x={-2.5} y={-4.5} width={5} height={4.5} rx={0.6} stroke="#3b2a20" stroke-width={0.6} />
            </g>
          </g>
        ))}
      </g>
      <g class="mb-landmarks">
        {board.landmarks.map((l) => (
          <g key={l.id} data-lm={l.id} transform={`translate(${l.x} ${l.y})`} class="mb-lm">
            <g class="mb-lm-scale">
              <g class="mb-lm-art">
                <ellipse cx={0} cy={1} rx={14} ry={4} fill="#000" opacity={0.25} />
                <LandmarkArt icon={l.icon} />
                <rect x={-18} y={-40} width={36} height={42} fill="transparent" />
              </g>
            </g>
          </g>
        ))}
      </g>
    </>
  );
}

/** Station, hub and Home names; which show is worked out per zoom by `layoutLabels`. */
function Labels({ board, homeAt }: { board: BoardModel; homeAt: Point | null }) {
  return useMemo(
    () => (
      <g class="mb-labels">
        {board.stations.map((s) => (
          <g
            key={s.id}
            data-lab={`station:${s.id}`}
            display="none"
            transform={`translate(${s.x} ${s.y})`}
            class="mb-lab mb-lab-st"
          >
            <text x={9} y={-5}>
              {s.name}
            </text>
          </g>
        ))}
        {/* A hub named like its station (Netaji Subhash Place) needs no second label. */}
        {board.hubs
          .filter((h) => !board.stations.some((s) => s.name === h.name))
          .map((h) => (
            <g
              key={h.id}
              data-lab={`hub:${h.id}`}
              display="none"
              transform={`translate(${h.x} ${h.y})`}
              class="mb-lab mb-lab-st mb-lab-hub"
            >
              <text x={9} y={12}>
                {h.name}
              </text>
            </g>
          ))}
        {homeAt && (
          <g transform={`translate(${homeAt.x} ${homeAt.y})`} class="mb-lab mb-lab-home">
            <text x={0} y={14} text-anchor="middle">
              Home
            </text>
          </g>
        )}
      </g>
    ),
    [homeAt?.x, homeAt?.y],
  );
}

/** Soft clouds drifting over the board. */
function Clouds() {
  const puffs: [number, number, number][] = [
    [0, 0, 22],
    [22, -8, 26],
    [46, 2, 20],
    [24, 10, 22],
  ];
  return (
    <g class="mb-clouds">
      {(
        [
          [80, 1.5, "a"],
          [330, 1.1, "b"],
          [560, 1.3, "c"],
          [720, 0.9, "a"],
        ] as const
      ).map(([y, s, cls], k) => (
        <g key={k} class={`mb-cloud mb-cloud-${cls}`}>
          <g transform={`translate(0 ${y}) scale(${s})`}>
            {puffs.map(([a, b, r]) => (
              <circle key={`${a}${b}`} cx={a} cy={b} r={r} />
            ))}
          </g>
        </g>
      ))}
    </g>
  );
}
