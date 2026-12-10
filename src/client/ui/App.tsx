import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { AccountActions, SignInSplash, useAuth } from "./AuthPanel";
import { CheckIn } from "./CheckIn";
import { Dialogue } from "./Dialogue";
import { Hud } from "./Hud";
import { APP_TITLES, Laptop, type LaptopApp } from "./Laptop";
import { LifeSummary, StartLifeCard, useLife } from "./LifePanel";
import { MapBoard } from "./MapBoard";
import { useUnreadCount } from "./Messages";
import { Panel } from "./Panel";
import { type Tab, TabBar } from "./TabBar";
import { Toasts } from "./Toasts";
import { TravelPanel } from "./TravelPanel";
import { WorldResting } from "./WorldResting";

type Health = { ok: boolean; db: boolean; presence: boolean };
/** What covers the game: nothing, the Profile, or one app from the tab bar. */
type Overlay = null | "profile" | LaptopApp;

export function App({ bridge }: { bridge: Bridge }) {
  const [health, setHealth] = useState<Health | null>(null);
  const auth = useAuth();
  const [scene, setScene] = useState("boot");

  useEffect(() => bridge.on("scene:changed", setScene), [bridge]);

  useEffect(() => {
    apiFetch("/api/health")
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false, presence: false }));
  }, []);

  return (
    <>
      {/* First, so the top bar, tab bar and trip sheet sit over the map. */}
      {scene === "map" && <MapBoard bridge={bridge} />}
      <WorldResting />
      {auth.player === null && <SignInSplash auth={auth} />}
      {auth.player && (
        <SignedIn key={auth.player.id} bridge={bridge} auth={auth} name={auth.player.name} scene={scene} />
      )}
      <TravelPanel bridge={bridge} />
      <Dialogue bridge={bridge} />
      <Toasts />
      <div class="health-badge">
        {health
          ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
          : "connecting…"}
      </div>
    </>
  );
}

function SignedIn(props: { bridge: Bridge; auth: ReturnType<typeof useAuth>; name: string; scene: string }) {
  const { bridge, auth, name, scene } = props;
  const [life, setLife] = useLife(bridge);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [unread] = useUnreadCount();

  // The laptop at Home opens LinkedOut.
  useEffect(() => bridge.on("laptop:open", () => setOverlay("linkedout")), [bridge]);

  const open = (next: Overlay) => {
    setOverlay(next);
    bridge.emit(next ? "panel:opened" : "panel:closed", undefined);
  };

  const onTab = (tab: Tab) => {
    if (tab === "world") open(null);
    else if (tab === "map") {
      open(null);
      bridge.emit("nav:map", undefined);
    } else open(tab);
  };

  if (life === undefined) return null;
  if (life === null)
    return (
      <>
        <div class="scrim" />
        <StartLifeCard bridge={bridge} onCreated={setLife} />
      </>
    );

  const current: Tab = overlay && overlay !== "profile" ? overlay : scene === "map" ? "map" : "world";
  return (
    <>
      <CheckIn bridge={bridge} />
      <Hud name={name} balance={life.bankBalance} onProfile={() => open("profile")} />
      {overlay && <button type="button" class="scrim" aria-label="Close" onClick={() => open(null)} />}
      {overlay === "profile" && (
        <Panel title="Your Life" onClose={() => open(null)}>
          <LifeSummary life={life} onErased={() => setLife(null)} />
          <AccountActions auth={auth} />
        </Panel>
      )}
      {overlay && overlay !== "profile" && (
        <Panel key={overlay} title={APP_TITLES[overlay]} onClose={() => open(null)}>
          <Laptop bridge={bridge} app={overlay} />
        </Panel>
      )}
      <TabBar current={current} unread={unread} onTab={onTab} />
    </>
  );
}
