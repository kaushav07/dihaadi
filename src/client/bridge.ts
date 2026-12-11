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
  plan: { fare: number; minutes: number; interchanges: number; hops: number; lineNames: string[] } | null;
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
  /** Game to UI: someone (or a signboard) in the street says something; `lines` are shown one page at a time. */
  "dialogue:open": { name: string; lines: string[] };
  /** UI to game: the Player read the last page, so the street can move again. */
  "dialogue:closed": undefined;
  /**
   * Game to UI: the Player walked up to a parked auto (`driver` numbers the autos in the street).
   * The street holds still until the UI sends `dialogue:closed` or `ride:started`.
   */
  "auto:hail": { driver: number };
  /** UI to game: the server took the fare; drive off and arrive in `to`'s street. */
  "ride:started": { to: Place; mode: RideMode; areaId: string };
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
  /** Game to UI: a street or Zone scene started. The quest client completes visit objectives from it. */
  "world:entered": { place: { kind: "area" | "hub" | "station"; id: string }; zone: string | null };
  /** Game to UI: the Player did an action to an animal; counts toward act objectives. */
  "world:act": { act: "pet" | "feed" | "shoo"; animal: string };
  /** UI to game: the day's quest state changed (accepted or done), so "!" markers should be refreshed. */
  "quests:changed": undefined;
};

type Handler<T> = (payload: T) => void;

/** A tiny typed event bus. One instance is created in main.tsx and handed to both sides. */
export type Bridge = {
  on<K extends keyof BridgeEvents>(event: K, handler: Handler<BridgeEvents[K]>): () => void;
  emit<K extends keyof BridgeEvents>(event: K, payload: BridgeEvents[K]): void;
};

export function createBridge(): Bridge {
  const handlers = new Map<keyof BridgeEvents, Set<Handler<never>>>();
  return {
    on(event, handler) {
      const set = handlers.get(event) ?? new Set();
      set.add(handler as Handler<never>);
      handlers.set(event, set);
      return () => {
        set.delete(handler as Handler<never>);
      };
    },
    emit(event, payload) {
      for (const h of [...(handlers.get(event) ?? [])]) (h as Handler<typeof payload>)(payload);
    },
  };
}
