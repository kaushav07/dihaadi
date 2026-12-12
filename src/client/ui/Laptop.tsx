import type { Bridge } from "../bridge";
import { LinkedOut } from "./LinkedOut";
import type { LaptopApp } from "./laptop-apps";
import { Payslips } from "./Payslips";
import { Work } from "./Work";

export { APP_TITLES, type LaptopApp } from "./laptop-apps";

/** One app from the tab bar. Switching apps remounts them, so each reloads fresh. */
export function Laptop({ bridge, app, office = false }: { bridge: Bridge; app: LaptopApp; office?: boolean }) {
  return (
    <div class="laptop">
      {app === "linkedout" && <LinkedOut />}
      {app === "work" && <Work bridge={bridge} office={office} />}
      {app === "payslips" && <Payslips />}
    </div>
  );
}
