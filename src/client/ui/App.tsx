import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { onEconomyBalance } from "../net/economy";
import { useShop } from "../shop-state";
import { AnimalMenu } from "./AnimalMenu";
import { AccountActions, type Auth, SignInSplash, useAuth } from "./AuthPanel";
import { AutoRide } from "./AutoRide";
import { CheckIn } from "./CheckIn";
import { CinemaCounter } from "./CinemaCounter";
import { Dialogue } from "./Dialogue";
import { Hud } from "./Hud";
import { type Life, LifeSummary, StartLifeCard, useLife } from "./LifePanel";
import { APP_TITLES, type LaptopApp } from "./laptop-apps";
import { lazy } from "./lazy";
import { useUnreadCount } from "./Messages";
import { MetroPanels } from "./MetroPanels";
import { MetroQuick } from "./MetroQuick";
import { loadOffice, officePost } from "./OfficeLife";
import { Panel } from "./Panel";
import { usePassportWatcher } from "./passport/watcher";
import type { PhoneApp } from "./phone/apps";
import { FamilyCall } from "./phone/FamilyCall";
import { Phone } from "./phone/Phone";
import type { PhoneDeps } from "./phone/PhoneScreens";
import { usePhoneLife } from "./phone/usePhoneLife";
import { Quests } from "./quests/Quests";
import { activeQuests, useQuestState } from "./quests/store";
import { ShopCounter } from "./ShopCounter";
import { SocialWorld } from "./social/SocialWorld";
import { type Tab, TabBar } from "./TabBar";
import { Toasts } from "./Toasts";
import { TransportSheet } from "./TransportSheet";
import { TravelPanel } from "./TravelPanel";
import { TutorialHint } from "./TutorialHint";
import { WorldResting } from "./WorldResting";

// Opened by the Player, not needed to boot: each loads as its own chunk on first open.
const MapBoard = lazy(() => import("./MapBoard").then((m) => m.MapBoard));
const Laptop = lazy(() => import("./Laptop").then((m) => m.Laptop));
const PhoneScreen = lazy(() => import("./phone/PhoneScreens").then((m) => m.PhoneScreen));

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
      <AnimalMenu bridge={bridge} />
      <Toasts />
      <div class="health-badge">
        {health
          ? `api ${health.ok ? "✓" : "✗"} · db ${health.db ? "✓" : "✗"} · presence ${health.presence ? "✓" : "✗"}`
          : "connecting…"}
      </div>
    </>
  );
}

function SignedIn(props: { bridge: Bridge; auth: Auth; name: string; scene: string }) {
  const [life, setLife] = useLife(props.bridge);
  if (life === undefined) return null;
  if (life === null)
    return (
      <>
        <div class="scrim" />
        <StartLifeCard bridge={props.bridge} onCreated={setLife} />
      </>
    );
  return <Playing {...props} life={life} setLife={setLife} />;
}

/** Tabs that open an app on the phone. */
const PHONE_TABS: Partial<Record<Tab, PhoneApp>> = { linkedout: "linkedout", work: "work", payslips: "paisa" };

function Playing(props: {
  bridge: Bridge;
  auth: Auth;
  name: string;
  scene: string;
  life: Life;
  setLife: (life: Life | null) => void;
}) {
  const { bridge, auth, name, scene, life, setLife } = props;
  const [overlay, setOverlay] = useState<Overlay>(null);
  /** The Work app opens on office life (from the office's pantry or your desk). */
  const [officeOpen, setOfficeOpen] = useState(false);
  /** The phone: put away (null), on its home screen, or in an app. */
  const [phone, setPhone] = useState<PhoneApp | "home" | null>(null);
  const [unread] = useUnreadCount();
  const phoneLife = usePhoneLife(bridge, life, name);
  const shop = useShop();
  useQuestState();
  usePassportWatcher(bridge);

  // The game waits for this before its first server call (where the Player is, the Home's things).
  useEffect(() => bridge.emit("life:ready", undefined), [bridge]);

  // The economy settles money on its own (rent, bills, Mummy-Papa's send-off): re-read the Life when it differs.
  useEffect(
    () =>
      onEconomyBalance((balance) => {
        if (balance !== life.bankBalance) bridge.emit("life:changed", undefined);
      }),
    [bridge, life.bankBalance],
  );

  // The laptop at Home opens LinkedOut on the laptop, not the phone.
  useEffect(
    () =>
      bridge.on("laptop:open", () => {
        setPhone(null);
        setOverlay("linkedout");
      }),
    [bridge],
  );

  const covered = (on: boolean) => bridge.emit(on ? "panel:opened" : "panel:closed", undefined);

  const open = (next: Overlay, office = false) => {
    setPhone(null);
    setOfficeOpen(office);
    setOverlay(next);
    covered(next !== null);
  };

  // In an office tower: the biometric machine punches in; the pantry and your desk open office life.
  useEffect(
    () =>
      bridge.on("office:use", ({ spot }) => {
        if (spot === "punch") {
          void officePost("/punch")
            .then((v) => v && bridge.emit("life:changed", undefined))
            .catch(() => {});
          return;
        }
        open("work", true);
      }),
    [bridge],
  );
  // What is on the pantry table today (a birthday cake, Diwali mithai) in the Player's own office.
  useEffect(
    () =>
      bridge.on("office:entered", ({ company }) => {
        if (!company) return;
        void loadOffice()
          .then((v) => {
            if (v?.company?.id !== company) return;
            const id = v.event?.id;
            bridge.emit("office:decor", {
              company,
              table: id === "birthday" ? "cake" : id === "diwali" ? "mithai" : null,
            });
          })
          .catch(() => {});
      }),
    [bridge],
  );

  const openPhone = (app: PhoneApp | "home" | null) => {
    if (app === "maaps") {
      // Maaps is the NCR Map itself.
      setPhone(null);
      covered(false);
      bridge.emit("nav:map", undefined);
      return;
    }
    setOverlay(null);
    setPhone(app);
    covered(app !== null);
  };

  const onTab = (tab: Tab) => {
    const app = PHONE_TABS[tab];
    if (app) openPhone(app);
    else if (tab === "world") {
      open(null);
      // On the map, Duniya means going back to where the Player is standing.
      if (scene === "map") bridge.emit("nav:world", undefined);
    } else if (tab === "map") {
      open(null);
      bridge.emit("nav:map", undefined);
    }
  };

  const phoneTab = (Object.keys(PHONE_TABS) as Tab[]).find((t) => PHONE_TABS[t] === phone);
  const current: Tab = phoneTab ?? (overlay && overlay !== "profile" ? overlay : scene === "map" ? "map" : "world");
  const badges = { whatsupp: phoneLife.unread.size, linkedout: unread, kaamchalu: activeQuests().length };
  const deps: PhoneDeps = {
    bridge,
    auth,
    life,
    phone: phoneLife,
    onErased: () => setLife(null),
    close: () => openPhone(null),
  };
  return (
    <>
      <CheckIn bridge={bridge} />
      <TutorialHint onPhone={() => openPhone("home")} />
      {auth.player && <FamilyCall bridge={bridge} playerId={auth.player.id} />}
      <Hud
        name={name}
        balance={life.bankBalance}
        onProfile={() => open("profile")}
        needs={shop?.needs ?? null}
        onNeeds={() => openPhone("jhola")}
      />
      {(overlay || phone) && (
        <button type="button" class="scrim" aria-label="Close" onClick={() => (phone ? openPhone(null) : open(null))} />
      )}
      {overlay === "profile" && (
        <Panel title="Your Life" onClose={() => open(null)}>
          <LifeSummary life={life} onErased={() => setLife(null)} />
          <AccountActions auth={auth} />
        </Panel>
      )}
      {overlay && overlay !== "profile" && (
        <Panel key={`${overlay}:${officeOpen}`} title={APP_TITLES[overlay]} onClose={() => open(null)}>
          <Laptop bridge={bridge} app={overlay} office={officeOpen} />
        </Panel>
      )}
      <TabBar current={current} unread={unread} onTab={onTab} />
      {!phone && (
        <button
          type="button"
          class="phone-fab"
          aria-label="Phone"
          data-buzz={phoneLife.unread.size > 0}
          onClick={() => openPhone("home")}
        >
          <span class="phone-fab-screen" aria-hidden="true">
            📱
          </span>
          {phoneLife.unread.size > 0 && <span class="phone-badge">{phoneLife.unread.size}</span>}
        </button>
      )}
      {phone && (
        <Phone app={phone} badges={badges} onOpen={openPhone} onClose={() => openPhone(null)}>
          {phone !== "home" && <PhoneScreen app={phone} deps={deps} />}
        </Phone>
      )}
      <AutoRide bridge={bridge} areaId={life.areaId} />
      <TransportSheet bridge={bridge} areaId={life.areaId} />
      <MetroPanels bridge={bridge} />
      <MetroQuick bridge={bridge} />
      <ShopCounter bridge={bridge} balance={life.bankBalance} />
      <CinemaCounter bridge={bridge} balance={life.bankBalance} />
      <Quests bridge={bridge} />
      <SocialWorld bridge={bridge} />
    </>
  );
}
