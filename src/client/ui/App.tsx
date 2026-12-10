import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { AuthPanel } from "./AuthPanel";
import { CheckIn } from "./CheckIn";
import { LifePanel } from "./LifePanel";
import { LinkedOut } from "./LinkedOut";
import { Panel } from "./Panel";
import { Payslips } from "./Payslips";
import { TravelPanel } from "./TravelPanel";
import { WorldResting } from "./WorldResting";

type Health = { ok: boolean; db: boolean; presence: boolean };

export function App({ bridge }: { bridge: Bridge }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [laptopOpen, setLaptopOpen] = useState(false);

  useEffect(() => bridge.on("laptop:open", () => setLaptopOpen(true)), [bridge]);

  const closeLaptop = () => {
    setLaptopOpen(false);
    bridge.emit("panel:closed", undefined);
  };

  useEffect(() => {
    apiFetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false, presence: false }));
  }, []);

  return (
    <>
      <WorldResting />
      <AuthPanel onPlayerChange={setPlayerId} />
      {playerId && <LifePanel key={playerId} bridge={bridge} />}
      {playerId && <CheckIn key={playerId} bridge={bridge} />}
      <TravelPanel bridge={bridge} />
      <div className="health-badge">
        {health
          ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
          : "connecting…"}
      </div>
      {laptopOpen && (
        <Panel title="Laptop" onClose={closeLaptop}>
          <Laptop />
        </Panel>
      )}
    </>
  );
}

/** The laptop's apps: LinkedOut and Payslips. */
function Laptop() {
  const [app, setApp] = useState<"linkedout" | "payslips">("linkedout");
  return (
    <>
      <nav class="laptop-apps">
        <button type="button" aria-current={app === "linkedout"} onClick={() => setApp("linkedout")}>
          LinkedOut
        </button>
        <button type="button" aria-current={app === "payslips"} onClick={() => setApp("payslips")}>
          Payslips
        </button>
      </nav>
      {app === "linkedout" ? <LinkedOut /> : <Payslips />}
    </>
  );
}
