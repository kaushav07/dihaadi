import Phaser from "phaser";
import type { Bridge } from "./bridge";
import { BootScene } from "./scenes/BootScene";
import { HomeScene } from "./scenes/HomeScene";
import { InteriorScene } from "./scenes/InteriorScene";
import { MapScene } from "./scenes/MapScene";
import { StreetScene } from "./scenes/StreetScene";
import { VenueScene } from "./scenes/VenueScene";
import { ZoneScene } from "./scenes/ZoneScene";

export function startGame(parent: HTMLElement, bridge: Bridge): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#1b1b2f",
    pixelArt: true,
    roundPixels: true,
    physics: { default: "arcade", arcade: { debug: false } },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene: [BootScene, HomeScene, MapScene, InteriorScene, StreetScene, VenueScene, ZoneScene],
  });
  game.registry.set("bridge", bridge);
  return game;
}
