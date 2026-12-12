import type { BusTrip } from "../../shared/bus";
import type { ErickshawQuote } from "../../shared/erickshaw";
import type { Place, Trip } from "../../shared/travel";
import type {
  Challan,
  LicenceQuestion,
  Listing,
  Offence,
  Parking,
  ResaleQuote,
  VehicleKind,
  VehicleState,
} from "../../shared/vehicle";
import { apiFetch } from "../api";
import { IN_CLASS } from "./in-class";

/** Buses, e-rickshaws and the Player's own vehicle, over /api/transit and /api/vehicle. */

export type Result<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string; status: number; body: Record<string, unknown> };

async function send<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T>> {
  const res = await apiFetch(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const error = typeof json.error === "string" ? json.error : `http_${res.status}`;
    return { ok: false, error, status: res.status, body: json };
  }
  return { ok: true, ...(json as T) };
}

type Started = { place: Place; trip: Trip; now: number; bankBalance: number };

export const rideBus = (route: string, to: Place, fare: number) =>
  send<Started & { bus: BusTrip }>("POST", "/api/transit/bus", { route, to, fare });

export const rideErickshaw = (to: Place) =>
  send<Started & { quote: ErickshawQuote }>("POST", "/api/transit/erickshaw", { to });

export type VehicleView = {
  /** The Player's vehicles, oldest first (a Life may keep a few). */
  vehicles: VehicleState[];
  challans: Challan[];
  /** Licences the Player holds. */
  licences: VehicleKind[];
  /** What OldX buyers pay for each vehicle now, by vehicle id. */
  resale: Record<string, ResaleQuote>;
  /** What the pound charges to release each towed vehicle, by vehicle id. */
  impound: Record<string, number>;
  listings: Listing[];
  /** The city the Player is in, for fuel prices. */
  cityId: string;
  now: number;
};

export const fetchVehicle = () => send<VehicleView>("GET", "/api/vehicle");

export type Changed = Pick<VehicleView, "vehicles" | "challans" | "resale" | "impound" | "licences"> & {
  bankBalance: number;
  price?: number;
};

/** The garage part of a changed answer, to fold into a VehicleView. */
export const garageOf = (r: Changed): Changed => ({
  vehicles: r.vehicles,
  challans: r.challans,
  resale: r.resale,
  impound: r.impound,
  licences: r.licences,
  bankBalance: r.bankBalance,
});

export const buyVehicle = (listingId: string) => send<Changed>("POST", "/api/vehicle/buy", { listingId });
export const fuelUp = (vehicleId: string, req: { full: true } | { rupees: number }) =>
  send<Changed & { milli: number; rupees: number }>("POST", "/api/vehicle/fuel", { vehicleId, ...req });
export const renewPapers = (vehicleId: string, paper: "puc" | "insurance") =>
  send<Changed>("POST", `/api/vehicle/${paper}`, { vehicleId });
export const buyHelmet = (vehicleId: string) => send<Changed>("POST", "/api/vehicle/helmet", { vehicleId });
export const transferRc = (vehicleId: string) => send<Changed>("POST", "/api/vehicle/rc", { vehicleId });
export const releaseVehicle = (vehicleId: string) => send<Changed>("POST", "/api/vehicle/release", { vehicleId });
export const payChallan = (id: string) =>
  send<Changed>("POST", `/api/vehicle/challans/${encodeURIComponent(id)}/pay`, {});
export const sellVehicle = (vehicleId: string, value: number) =>
  send<Changed & { sold: ResaleQuote }>("POST", "/api/vehicle/sell", { vehicleId, value });
export const driveTo = (vehicleId: string, to: Place, parking: Parking) =>
  send<
    Started & {
      km: number;
      minutes: number;
      parking: number;
      towed: boolean;
      challans: { offence: Offence; amount: number }[];
    }
  >("POST", "/api/vehicle/drive", { vehicleId, to, parking });
export const licenceTest = (kind: VehicleKind) =>
  send<{ kind: VehicleKind; fee: number; questions: Omit<LicenceQuestion, "answer">[] }>(
    "GET",
    `/api/vehicle/licence/${kind}`,
  );
export const takeLicenceTest = (kind: VehicleKind, answers: Record<string, number>) =>
  send<Changed & { passed: boolean; right: number; of: number }>("POST", "/api/vehicle/licence", { kind, answers });

/** What a failed transport call means, in Hinglish. */
export const TRANSPORT_ERRORS: Record<string, string> = {
  insufficient_funds: "Bank mein itne paise nahi hain.",
  in_transit: "Aap pehle se raste mein ho.",
  in_class: IN_CLASS,
  no_bus: "Is time koi bus nahi. Board pe likha hai: 'Agli bus subah'.",
  not_on_route: "Yeh bus wahan nahi jaati.",
  fare_changed: "Agli bus doosri hai (AC/non-AC). Kiraya badal gaya, phir se dekho.",
  too_far: "Itni door nahi jaate.",
  not_at_station: "E-rickshaw metro station ke bahar milte hain.",
  no_vehicle: "Pehle gaadi to lo. OldX khol ke dekho.",
  garage_full: "Teen gaadiyan ho gayi. Society wale ab parking ka bill bhejenge.",
  already_bought: "Yeh gaadi aap le chuke ho. Ad abhi tak hata nahi.",
  impounded: "Gaadi crane utha ke le gayi. Pehle pound se chhudao.",
  not_impounded: "Gaadi aapke paas hi hai.",
  rc_done: "RC pehle se aapke naam hai.",
  has_licence: "Licence pehle se hai. Wallet mein rakho.",
  sold: "Yeh ad hat gaya. Bik gayi, ya scam tha.",
  tank_full: "Tank full hai. Aur daaloge toh sadak pe behega.",
  low_fuel: "Petrol/CNG kam hai. Pump pe chalo pehle.",
  has_helmet: "Helmet pehle se hai. Pehno bhi.",
  not_two_wheeler: "Car mein helmet? Seatbelt laga lo.",
  paid: "Yeh challan bhar diya hai.",
  price_changed: "Buyer ne rate badal diya. Phir se dekho.",
  challans_exceed: "Challan gaadi ki keemat se zyada hain. Pehle kuch bharo.",
};

export const transportError = (code: string) => TRANSPORT_ERRORS[code] ?? `Kuch gadbad ho gayi (${code}).`;
