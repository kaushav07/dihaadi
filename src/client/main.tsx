import { render } from "preact";
import { createBridge } from "./bridge";
import { startGame } from "./game";
import { App } from "./ui/App";

function mustFind(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el;
}

const bridge = createBridge();
startGame(mustFind("game"), bridge);
render(<App bridge={bridge} />, mustFind("ui"));
