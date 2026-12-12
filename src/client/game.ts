import Phaser from "phaser";
import { MS_PER_GAME_MINUTE } from "../shared/clock";
import { type Bridge, onTheWayLine } from "./bridge";
import { BootScene } from "./scenes/BootScene";
import { CinemaHallScene } from "./scenes/CinemaHallScene";
import { HomeScene } from "./scenes/HomeScene";
import { InteriorScene } from "./scenes/InteriorScene";
import { MallShopScene } from "./scenes/MallShopScene";
import { MapScene } from "./scenes/MapScene";
import { StationScene } from "./scenes/StationScene";
import type { StreetData } from "./scenes/StreetScene";
import { StreetScene } from "./scenes/StreetScene";
import { goTo } from "./scenes/transition";
import { VenueScene } from "./scenes/VenueScene";
import { ZoneScene } from "./scenes/ZoneScene";
import { toast } from "./toasts";

export function startGame(parent: HTMLElement, bridge: Bridge): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#1b1b2f",
    pixelArt: true,
    roundPixels: true,
    physics: { default: "arcade", arcade: { debug: false } },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene: [
      BootScene,
      HomeScene,
      MapScene,
      InteriorScene,
      StreetScene,
      VenueScene,
      ZoneScene,
      MallShopScene,
      CinemaHallScene,
      StationScene,
    ],
  });
  game.registry.set("bridge", bridge);
  releaseKeysWhileTyping(game);
  // A Ubar booked from Home, the map or a station hall: no street to drive off from, so go
  // straight to the destination's street. Streets and venues play their own ride.
  bridge.on("ride:started", (ride) => {
    if (game.scene.isActive("street") || game.scene.isActive("venue")) return;
    const go = () => {
      const from = game.scene.getScenes(true)[0];
      if (from) goTo(from, "street", { place: ride.to, areaId: ride.areaId } satisfies StreetData);
    };
    // Wait for the server's arrival time, or the street would answer "in transit".
    const wait = (ride.arriveBy ?? 0) - Date.now();
    if (wait <= 0) go();
    else {
      toast(onTheWayLine(wait, MS_PER_GAME_MINUTE), "gold", "🛣️");
      setTimeout(go, wait);
    }
  });
  return game;
}

/** True for an element the Player types into: a text box, a text area or editable text. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "submit"].includes(el.type);
}

/**
 * Scenes capture W, A, S, D, E and Space for walking, which swallowed those letters in every text
 * box (WhatsUpp, a typed reply to Mummy). While a text box has focus the game's keyboard is off.
 */
function releaseKeysWhileTyping(game: Phaser.Game): void {
  const sync = () => {
    const kb = game.input?.keyboard;
    if (kb) kb.enabled = !isTypingTarget(document.activeElement);
  };
  document.addEventListener("focusin", sync);
  document.addEventListener("focusout", () => setTimeout(sync, 0));
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    document.removeEventListener("focusin", sync);
  });
}
