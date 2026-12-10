import { render } from "preact";
import { startGame } from "./game";
import { App } from "./ui/App";

startGame(document.getElementById("game")!);
render(<App />, document.getElementById("ui")!);
