import { render } from "preact";
import { startGame } from "./game";
import { App } from "./ui/App";

function mustFind(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in index.html`);
  return el;
}

startGame(mustFind("game"));
render(<App />, mustFind("ui"));
