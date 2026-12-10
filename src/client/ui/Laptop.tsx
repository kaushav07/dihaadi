import type { Bridge } from "../bridge";
import { LinkedOut } from "./LinkedOut";
import { Payslips } from "./Payslips";
import { Work } from "./Work";

export type LaptopApp = "linkedout" | "work" | "payslips";

export const APP_TITLES: Record<LaptopApp, string> = { linkedout: "LinkedOut", work: "Kaam", payslips: "Paisa" };

/** One app from the tab bar. Switching apps remounts them, so each reloads fresh. */
export function Laptop({ bridge, app }: { bridge: Bridge; app: LaptopApp }) {
  return (
    <div class="laptop">
      {app === "linkedout" && <LinkedOut />}
      {app === "work" && <Work bridge={bridge} />}
      {app === "payslips" && <Payslips />}
    </div>
  );
}
