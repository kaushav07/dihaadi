import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../bridge";
import { AuthPanel } from "./AuthPanel";
import { Panel } from "./Panel";

type Health = { ok: boolean; db: boolean; presence: boolean };

export function App({ bridge }: { bridge: Bridge }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [laptopOpen, setLaptopOpen] = useState(false);

  useEffect(() => bridge.on("laptop:open", () => setLaptopOpen(true)), [bridge]);

  const closeLaptop = () => {
    setLaptopOpen(false);
    bridge.emit("panel:closed", undefined);
  };

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false, presence: false }));
  }, []);

  return (
    <>
      <AuthPanel />
      <div style={{ position: "absolute", top: 8, right: 8, fontSize: 12, opacity: 0.7 }}>
        {health
          ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
          : "connecting…"}
      </div>
      {laptopOpen && <Panel title="Laptop" onClose={closeLaptop} />}
    </>
  );
}
