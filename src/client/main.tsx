import { render } from "preact";
import { installAudio } from "./audio";
import { createBridge } from "./bridge";
import { App } from "./ui/App";

function mustFind(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el;
}

const bridge = createBridge();
// Phaser and the scenes are the biggest part of the code: load them as their own chunk so the
// UI shell parses and paints while the game downloads. Scenes only talk to the UI through the
// bridge, whose UI listeners are attached by the time any scene starts.
const game = mustFind("game");
void import("./game").then(({ startGame }) => startGame(game, bridge));
render(<App bridge={bridge} />, mustFind("ui"));
// Sound waits for the first tap or key, then loads its engine as a chunk of its own.
installAudio();
