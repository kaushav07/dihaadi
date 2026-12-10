import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { AuthPanel } from "./AuthPanel";
import { CheckIn } from "./CheckIn";
import { Laptop } from "./Laptop";
import { LifePanel } from "./LifePanel";
import { Panel } from "./Panel";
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
          <Laptop bridge={bridge} />
        </Panel>
      )}
    </>
  );
}
