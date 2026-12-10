import { useState } from "preact/hooks";
import type { Bridge } from "../bridge";
import { LinkedOut } from "./LinkedOut";
import { Work } from "./Work";

type App = "linkedout" | "work";

/** The laptop's desktop: a dock of apps. Switching apps remounts them, so each reloads fresh. */
export function Laptop({ bridge }: { bridge: Bridge }) {
  const [app, setApp] = useState<App>("linkedout");
  return (
    <div class="laptop">
      <nav class="laptop-dock">
        <button type="button" onClick={() => setApp("linkedout")} aria-current={app === "linkedout"}>
          LinkedOut
        </button>
        <button type="button" onClick={() => setApp("work")} aria-current={app === "work"}>
          Work
        </button>
      </nav>
      {app === "linkedout" && <LinkedOut />}
      {app === "work" && <Work bridge={bridge} />}
    </div>
  );
}
