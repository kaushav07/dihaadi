import Phaser from "phaser";
import type { Bridge } from "./bridge";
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
  // A Ubar booked from Home, the map or a station hall: no street to drive off from, so go
  // straight to the destination's street. Streets and venues play their own ride.
  bridge.on("ride:started", (ride) => {
    if (game.scene.isActive("street") || game.scene.isActive("venue")) return;
    const from = game.scene.getScenes(true)[0];
    if (from) goTo(from, "street", { place: ride.to, areaId: ride.areaId } satisfies StreetData);
  });
  return game;
}
