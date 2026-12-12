import type { Bridge } from "../../bridge";
import type { Auth } from "../AuthPanel";
import { AccountActions } from "../AuthPanel";
import { Laptop } from "../Laptop";
import { type Life, LifeSummary } from "../LifePanel";
import { QrSheet } from "../MetroPanels";
import { SoundSettings } from "../SoundSettings";
import { DilliDiary } from "../social/DilliDiary";
import { Kahaani } from "../social/Kahaani";
import { Yaar } from "../social/Yaar";
import { BATTERY, CARRIER, type PhoneApp } from "./apps";
import { CalendarApp } from "./CalendarApp";
import { Chauka } from "./Chauka";
import { Gaadi } from "./Gaadi";
import { Ghar } from "./Ghar";
import { GigPartner } from "./GigPartner";
import { Instaglam } from "./Instaglam";
import { Jhola } from "./Jhola";
import { Jugaad } from "./Jugaad";
import { KaamChalu } from "./KaamChalu";
import { KaamDhanda } from "./KaamDhanda";
import { OldX } from "./OldX";
import { Padhai } from "./Padhai";
import { PassportApp } from "./PassportApp";
import { PhonePaisa } from "./PhonePaisa";
import { RaatKiDilli } from "./RaatKiDilli";
import { Rasoi } from "./Rasoi";
import { Rishte } from "./Rishte";
import { Taiyari } from "./Taiyari";
import { Ubar } from "./Ubar";
import { Ugao } from "./Ugao";
import type { PhoneLife } from "./usePhoneLife";
import { WhatsUpp } from "./WhatsUpp";
import { Zeptoh } from "./Zeptoh";
import { Zwiggy } from "./Zwiggy";

export type PhoneDeps = {
  bridge: Bridge;
  auth: Auth;
  life: Life;
  phone: PhoneLife;
  onErased: () => void;
  /** Put the phone away (an app that hands over to the game, like Ubar after booking). */
  close: () => void;
};

/** What an open app shows inside the phone. Maaps never shows: it opens the NCR Map instead. */
export function PhoneScreen({ app, deps }: { app: PhoneApp; deps: PhoneDeps }) {
  switch (app) {
    case "whatsupp":
      return <WhatsUpp phone={deps.phone} />;
    case "instaglam":
      return <Instaglam />;
    case "linkedout":
      return <Laptop bridge={deps.bridge} app="linkedout" />;
    case "work":
      return <Laptop bridge={deps.bridge} app="work" />;
    case "kaamchalu":
      return <KaamChalu areaId={deps.life.areaId} />;
    case "yaar":
      return <Yaar bridge={deps.bridge} />;
    case "kahaani":
      return <Kahaani bridge={deps.bridge} />;
    case "rishte":
      return <Rishte bridge={deps.bridge} homeAreaId={deps.life.areaId} />;
    case "diary":
      return <DilliDiary bridge={deps.bridge} />;
    case "paisa":
      return (
        <PhonePaisa bridge={deps.bridge} upiId={deps.auth.player?.name.toLowerCase().replace(/\s+/g, ".") ?? "you"} />
      );
    case "ghar":
      return <Ghar bridge={deps.bridge} />;
    case "rasoi":
      return <Rasoi bridge={deps.bridge} />;
    case "chauka":
      return <Chauka bridge={deps.bridge} />;
    case "kaamdhanda":
      return <KaamDhanda bridge={deps.bridge} />;
    case "padhai":
      return <Padhai bridge={deps.bridge} />;
    case "passport":
      return <PassportApp />;
    case "raat":
      return <RaatKiDilli bridge={deps.bridge} />;
    case "ugao":
      return <Ugao bridge={deps.bridge} />;
    case "jugaad":
      return <Jugaad bridge={deps.bridge} />;
    case "taiyari":
      return <Taiyari bridge={deps.bridge} />;
    case "zwiggy":
      return <Zwiggy bridge={deps.bridge} />;
    case "ubar":
      return <Ubar bridge={deps.bridge} areaId={deps.life.areaId} close={deps.close} />;
    case "oldx":
      return <OldX bridge={deps.bridge} />;
    case "gaadi":
      return <Gaadi bridge={deps.bridge} areaId={deps.life.areaId} close={deps.close} />;
    case "rapid-qr":
      // Namo Bharat QR tickets on the phone: from any RRTS station, bought from anywhere.
      return <QrSheet bridge={deps.bridge} fromStationId={null} onClose={deps.close} inPhone />;
    case "zeptoh":
      return <Zeptoh bridge={deps.bridge} />;
    case "jhola":
      return <Jhola bridge={deps.bridge} />;
    case "zwiggy-partner":
    case "zeptoh-rider":
    case "rapidoo":
    case "ubar-driver":
      return <GigPartner key={app} bridge={deps.bridge} app={app} areaId={deps.life.areaId} close={deps.close} />;
    case "calendar":
      return <CalendarApp />;
    case "settings":
      return (
        <div class="laptop">
          <ul class="phone-settings">
            <li>
              🔋 Battery{" "}
              <span>
                {BATTERY}% (it has always been {BATTERY}%)
              </span>
            </li>
            <li>
              💾 Storage <span>99% full of Good Morning forwards</span>
            </li>
            <li>
              ⬆️ Software update <span>Remind me tomorrow (forever)</span>
            </li>
            <li>
              📶 Network <span>{CARRIER}, one bar, full confidence</span>
            </li>
          </ul>
          <SoundSettings />
          <LifeSummary life={deps.life} onErased={deps.onErased} />
          <AccountActions auth={deps.auth} />
        </div>
      );
    default:
      return <p class="phone-soon">Installing… 99% (since 2019)</p>;
  }
}
