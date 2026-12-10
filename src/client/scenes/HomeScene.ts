import { ASSETS } from "../game/assets";
import { RoomScene } from "./RoomScene";

/** The Player's Home: private, so no presence. The laptop opens the Laptop panel. */
export class HomeScene extends RoomScene {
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
  }
}
