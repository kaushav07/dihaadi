import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import { AuthPanel } from "./AuthPanel";
import { WorldResting } from "./WorldResting";

type Health = { ok: boolean; db: boolean; presence: boolean };

export function App() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    apiFetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false, presence: false }));
  }, []);

  return (
    <>
      <WorldResting />
      <AuthPanel />
      <div style={{ position: "absolute", top: 8, right: 8, fontSize: 12, opacity: 0.7 }}>
        {health
          ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
          : "connecting…"}
      </div>
    </>
  );
}
