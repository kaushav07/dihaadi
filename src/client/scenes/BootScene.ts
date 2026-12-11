import Phaser from "phaser";
import { HOME } from "../../shared/travel";
import { generateZone } from "../../shared/world/zone";
import { ASSETS } from "../game/assets";
import { TILE_SIZE } from "../game/constants";
import { fetchLocation } from "../net/api";
import type { MallRoomData } from "./MallShopScene";
import { neighbourhoodFor, type StreetData, type VenueData, type ZoneData } from "./StreetScene";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2, "Dihaadi\nBerozgaari se Boss tak", {
        align: "center",
        fontSize: "24px",
        color: "#f4f1de",
      })
      .setOrigin(0.5);

    this.load.image(ASSETS.tileset, "assets/placeholder/tileset.png");
    this.load.spritesheet(ASSETS.avatar, "assets/placeholder/avatar.png", {
      frameWidth: TILE_SIZE,
      frameHeight: TILE_SIZE,
    });
    this.load.spritesheet(ASSETS.npcs, "assets/placeholder/npcs.png", {
      frameWidth: TILE_SIZE,
      frameHeight: TILE_SIZE,
    });
    this.load.spritesheet(ASSETS.emblems, "assets/placeholder/emblems.png", {
      frameWidth: TILE_SIZE,
      frameHeight: TILE_SIZE,
    });
    this.load.tilemapTiledJSON(ASSETS.homeMap, "assets/maps/home-room.json");
    this.load.tilemapTiledJSON(ASSETS.officeMap, "assets/maps/office-hub.json");
    this.load.tilemapTiledJSON(ASSETS.stationMap, "assets/maps/metro-station.json");
  }

  /** Start where the Player is: Home, on the map while travelling, or in the street of a station or hub. */
  create(): void {
    // Dev only, for screenshots: `?scene=map`, or `?scene=hub&id=cyber-city` / `?scene=station&id=rajiv-chowk`
    // for an interior.
    if (import.meta.env.DEV) {
      const params = new URLSearchParams(location.search);
      const jump = params.get("scene");
      const id = params.get("id");
      if (jump === "map") {
        this.scene.start("map");
        return;
      }
      if ((jump === "hub" || jump === "station") && id) {
        this.scene.start("interior", { place: { kind: jump, id } });
        return;
      }
      // `?scene=street&kind=hub&id=cyber-city`, `kind=station`, or `kind=area` for that Area as Home.
      const kind = params.get("kind");
      if (jump === "street" && id && (kind === "hub" || kind === "station" || kind === "area")) {
        const data: StreetData = kind === "area" ? { place: HOME, areaId: id } : { place: { kind, id } };
        // `&door=N` walks straight in through that street door (an Outlet or a tower).
        // `&zone=india-gate` walks through that Zone's gate (a market or landmark).
        const zone = params.get("zone");
        if (zone) {
          const gate = neighbourhoodFor(data)?.hood.doors.findIndex((d) => d.zone === zone) ?? -1;
          const into: ZoneData = { street: { ...data, door: gate }, zone };
          // `&shop=H%26M` in a mall walks on into that shop.
          const shop = params.get("shop");
          const inner = shop ? (generateZone(zone)?.doors.findIndex((d) => d.shop === shop) ?? -1) : -1;
          if (inner >= 0) {
            this.scene.start("mallshop", { zone: into, door: inner } satisfies MallRoomData);
            return;
          }
          this.scene.start("zone", into);
          return;
        }
        const door = Number(params.get("door"));
        if (params.has("door") && Number.isInteger(door)) {
          this.scene.start("venue", { street: { ...data, door } } satisfies VenueData);
          return;
        }
        this.scene.start("street", data);
        return;
      }
    }
    fetchLocation()
      .then((found) => {
        const view = found?.location;
        if (!view || (!view.trip && view.place.kind === "home")) this.scene.start("home");
        else if (view.trip) this.scene.start("map");
        else this.scene.start("street", { place: view.place } satisfies StreetData);
      })
      .catch(() => this.scene.start("home"));
  }
}
