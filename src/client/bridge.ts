import type { Livery } from "../shared/bus";
import type { Heading } from "../shared/metro-rules";
import type { MetroState } from "../shared/metro-trip";
import type { RideMode } from "../shared/ride";
import type { LocationView, Place } from "../shared/travel";
import type { Animal, AnimalAct } from "../shared/world/animals";

/** A place picked on the NCR Map, with the trip there as the client plans it. */
export type TravelChoice = {
  place: Place;
  name: string;
  /** The Player is already here (and not travelling): offer to go in instead. */
  here: boolean;
  /** Null when no trip can be planned (signed out, no Life, or travelling). */
  plan: {
    fare: number;
    minutes: number;
    interchanges: number;
    hops: number;
    lineNames: string[];
    /** Where the Player gets on the metro and off it (the same station for a walk). */
    fromStationId?: string;
    toStationId?: string;
    /** Where the Player is now. */
    from?: Place;
  } | null;
  /** The metro lines at the place, for coloured chips. */
  lines?: { name: string; colour: string }[];
  /** Names of a few Outlets in the place's neighbourhood. */
  outlets?: string[];
  /** The place is in a city the Player has not been to yet. */
  newCity?: boolean;
};

/** Events passing between the Phaser game and the Preact UI. Add new ones here. */
export type BridgeEvents = {
  /** Game to UI: the Player picked a place on the NCR Map. */
  "map:select": TravelChoice;
  /** UI to game: go into the place the Player is at. */
  "map:enter": Place;
  /** UI to game: the trip sheet was closed without travelling, so the map drops its preview. */
  "map:deselect": undefined;
  /** UI to game: the server accepted a trip; the map shows it until arrival. */
  "travel:started": LocationView;
  /** Anything that changed the Life (a fare paid): panels showing it should reload. */
  "life:changed": undefined;
  /**
   * UI to game: a signed-in Player with a Life is playing. Until then the game makes no server
   * calls (a signed-out boot would only get 401s, a new Player's Life does not exist yet).
   */
  "life:ready": undefined;
  /** UI to UI: the Player just started a Life, so today can be Checked in. */
  "life:started": undefined;
  /** Game to UI: the Player used the laptop. */
  "laptop:open": undefined;
  /** UI to game: a panel now covers the game, so the avatar stands still. */
  "panel:opened": undefined;
  /** UI to game: the open panel was closed. */
  "panel:closed": undefined;
  /** Game to UI: a scene started ("home", "map", "interior"), so the tab bar can follow. */
  "scene:changed": string;
  /** UI to game: show the NCR Map (the Map tab). */
  "nav:map": undefined;
  /** UI to game: leave the map for wherever the Player is (the Duniya tab). */
  "nav:world": undefined;
  /** Game to UI: someone (or a signboard) in the street says something; `lines` are shown one page at a time. */
  "dialogue:open": { name: string; lines: string[] };
  /** UI to game: the Player read the last page, so the street can move again. */
  "dialogue:closed": undefined;
  /**
   * Game to UI: the Player walked up to a parked auto (`driver` numbers the autos in the street).
   * The street holds still until the UI sends `dialogue:closed` or `ride:started`.
   */
  "auto:hail": { driver: number };
  /**
   * UI to game: the server took the fare; drive off and arrive in `to`'s street. A bus says which
   * livery came; the Player's own vehicle says whether it is a scooter or a car.
   */
  "ride:started": {
    to: Place;
    mode: RideMode | "bus" | "erickshaw" | "drive";
    areaId: string;
    livery?: Livery;
    vehicle?: "two-wheeler" | "car";
    /**
     * When (this browser's `Date.now()`) the server says the trip ends; see `arriveBy`. The
     * destination's street waits for it, since the server refuses most actions mid-trip.
     */
    arriveBy?: number;
  };
  /**
   * Game to UI: the Player walked up to a bus stop, an e-rickshaw stand or a petrol pump. The
   * street holds still until the UI sends `dialogue:closed` or `ride:started`.
   */
  "transport:spot": { spot: "bus-stop" | "erickshaw" | "fuel-pump" };
  /** Game to UI: the Player walked up to a station's ticket counter, a TVM, or Namo Bharat's QR machine. */
  "metro:counter": { stationId: string; machine: "counter" | "tvm" | "qr" };
  /** Game to UI: the Player stepped aboard a train; ask where to get off. */
  "metro:alight": { stationId: string; lineId: string; heading: Heading };
  /** UI to game: the stop picked to ride to, or null to step back off the train. */
  "metro:board": { toStationId: string; premium?: boolean } | null;
  /** UI to game: a card or token was bought or recharged. */
  "metro:changed": MetroState;
  /** Game to UI: on a quick (Smart Card) journey the Player reached a station; carry on. */
  "metro:quick": { stationId: string };
  /**
   * Game to UI: the Player walked up to someone who sells things (a counter, a booth, a hawker).
   * The street holds still until the UI sends `dialogue:closed`.
   */
  "shop:open": { shop: string; name: string; greeting: string };
  /** UI to game: the Player is eating or drinking; show it on the avatar for a moment. */
  /** Eating, drinking, or (`show`) sitting through a movie or a game zone where the Player stands. */
  "eat:start": { emoji: string; minutes: number; show?: boolean };
  /**
   * Game to UI: the Player walked up to an animal; offer what to do with it. The street holds
   * still until the UI sends `animal:chose` or (left alone) `dialogue:closed`.
   */
  "animal:menu": { animal: Animal; name: string };
  /** UI to game: what the Player does with the animal. The game answers with a dialogue line. */
  "animal:chose": { act: AnimalAct };
  /**
   * Game to UI: the Player talked to a side quest giver (`questId` from `questGiversAt`). The UI opens the
   * offer; the street holds still until it sends `dialogue:closed`.
   */
  "quest:talk": { questId: string };
  /**
   * Game to UI: the Player talked to one of the recurring friends. The UI opens what they can do
   * together; the street holds still until it sends `dialogue:closed`.
   */
  "friend:talk": { friendId: string };
  /**
   * Game to UI: the Player used something in an office tower: the biometric machine ("punch"),
   * the pantry ("pantry") or their desk ("desk"). `company` is the tower's Company, if any.
   */
  "office:use": { spot: "punch" | "pantry" | "desk"; company: string | null };
  /** Game to UI: the Player walked into an office tower (the UI answers with `office:decor`). */
  "office:entered": { company: string | null };
  /** UI to game: what is on the pantry table today in the Player's office. */
  "office:decor": { company: string; table: "cake" | "mithai" | null };
  /** Game to UI: a street or Zone scene started. The quest client completes visit objectives from it. */
  "world:entered": { place: { kind: "area" | "hub" | "station"; id: string }; zone: string | null };
  /** Game to UI: the Player did an action to an animal; counts toward act objectives. */
  "world:act": { act: "pet" | "feed" | "shoo"; animal: string };
  /** UI to game: the day's quest state changed (accepted or done), so "!" markers should be refreshed. */
  "quests:changed": undefined;
};

type Handler<T> = (payload: T) => void;

/** A tiny typed event bus. One instance is created in main.tsx and handed to both sides. */
/** Slack for rounding and the request's way back, so the street never opens a moment early. */
const ARRIVAL_SLACK_MS = 400;

/**
 * This browser's time at which a trip the server just started ends. Uses the gap between the
 * server's `now` and `trip.arrivesAt`, so a clock that runs fast or slow here does not matter.
 */
export function arriveBy(started: { trip: { arrivesAt: number }; now: number }, localNow = Date.now()): number {
  return localNow + Math.max(0, started.trip.arrivesAt - started.now) + ARRIVAL_SLACK_MS;
}

/** What the Player hears while the trip is still on the road after the ride animation ends. */
export function onTheWayLine(waitMs: number, msPerGameMinute: number): string {
  const minutes = Math.max(1, Math.round(waitMs / msPerGameMinute));
  return `Raaste mein… ${minutes} min aur. (Jam hai, horn se khulega nahi.)`;
}

export type Bridge = {
  /**
   * Subscribe to an event. With `replay`, the handler also gets the last payload emitted before it
   * subscribed (if any), for UI that mounts after the scene already said where the Player is.
   */
  on<K extends keyof BridgeEvents>(
    event: K,
    handler: Handler<BridgeEvents[K]>,
    opts?: { replay?: boolean },
  ): () => void;
  emit<K extends keyof BridgeEvents>(event: K, payload: BridgeEvents[K]): void;
};

export function createBridge(): Bridge {
  const handlers = new Map<keyof BridgeEvents, Set<Handler<never>>>();
  const last = new Map<keyof BridgeEvents, { payload: unknown }>();
  return {
    on(event, handler, opts) {
      const set = handlers.get(event) ?? new Set();
      set.add(handler as Handler<never>);
      handlers.set(event, set);
      const held = opts?.replay ? last.get(event) : undefined;
      if (held) handler(held.payload as BridgeEvents[typeof event]);
      return () => {
        set.delete(handler as Handler<never>);
      };
    },
    emit(event, payload) {
      last.set(event, { payload });
      for (const h of [...(handlers.get(event) ?? [])]) (h as Handler<typeof payload>)(payload);
    },
  };
}

/** Resolves once the UI says a signed-in Player with a Life is playing (at once if it already has). */
export function whenPlaying(bridge: Bridge): Promise<void> {
  return new Promise((resolve) => {
    let off: (() => void) | null = null;
    let done = false;
    off = bridge.on(
      "life:ready",
      () => {
        done = true;
        off?.();
        resolve();
      },
      { replay: true },
    );
    if (done) off();
  });
}
