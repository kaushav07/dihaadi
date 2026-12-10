import { HOME } from "../../shared/travel";
import { ASSETS } from "../game/assets";
import { fetchLife } from "../net/api";
import { RoomScene } from "./RoomScene";
import type { StreetData } from "./StreetScene";
import { goTo } from "./transition";

/**
 * The Player's Home: private, so no presence. The laptop opens the Laptop panel; the door
 * leads out to the street of their Home Area (or the NCR Map if the Area is unknown).
 */
export class HomeScene extends RoomScene {
  private goingOut = false;

  constructor() {
    super("home");
  }

  protected mapKey(): string {
    return ASSETS.homeMap;
  }

  protected setupRoom(): void {
    this.addInteractable("laptop", () => {
      this.panelOpen = true;
      this.bridge.emit("laptop:open", undefined);
    });
    this.addInteractable("door", () => void this.goOutside());
  }

  private async goOutside(): Promise<void> {
    if (this.goingOut) return;
    this.goingOut = true;
    const life = await fetchLife().catch(() => null);
    if (!this.scene.isActive()) return;
    if (life) goTo(this, "street", { place: HOME, areaId: life.areaId } satisfies StreetData);
    else goTo(this, "map");
    this.goingOut = false;
  }
}
