import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../bridge";

type Health = { ok: boolean; db: boolean; presence: boolean };

export function App(_props: { bridge: Bridge }) {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false, presence: false }));
  }, []);

  return (
    <div style={{ position: "absolute", top: 8, right: 8, fontSize: 12, opacity: 0.7 }}>
      {health
        ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
        : "connecting…"}
    </div>
  );
}
