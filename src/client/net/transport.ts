import type { BusTrip } from "../../shared/bus";
import type { ErickshawQuote } from "../../shared/erickshaw";
import type { Place, Trip } from "../../shared/travel";
import type { Challan, Listing, Offence, Parking, ResaleQuote, VehicleState } from "../../shared/vehicle";
import { apiFetch } from "../api";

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
  vehicle: VehicleState | null;
  challans: Challan[];
  /** What OldX buyers pay for the Player's vehicle now; null with none. */
  resale: ResaleQuote | null;
  listings: Listing[];
  /** The city the Player is in, for fuel prices. */
  cityId: string;
  now: number;
};

export const fetchVehicle = () => send<VehicleView>("GET", "/api/vehicle");

type Changed = Pick<VehicleView, "vehicle" | "challans" | "resale"> & { bankBalance: number; price?: number };

export const buyVehicle = (listingId: string) => send<Changed>("POST", "/api/vehicle/buy", { listingId });
export const fuelUp = (req: { full: true } | { rupees: number }) =>
  send<Changed & { milli: number; rupees: number }>("POST", "/api/vehicle/fuel", req);
export const renewPapers = (paper: "puc" | "insurance") => send<Changed>("POST", `/api/vehicle/${paper}`, {});
export const buyHelmet = () => send<Changed>("POST", "/api/vehicle/helmet", {});
export const payChallan = (id: string) =>
  send<Changed>("POST", `/api/vehicle/challans/${encodeURIComponent(id)}/pay`, {});
export const sellVehicle = (value: number) =>
  send<Changed & { sold: ResaleQuote }>("POST", "/api/vehicle/sell", { value });
export const driveTo = (to: Place, parking: Parking) =>
  send<Started & { km: number; minutes: number; parking: number; challans: { offence: Offence; amount: number }[] }>(
    "POST",
    "/api/vehicle/drive",
    { to, parking },
  );

/** What a failed transport call means, in Hinglish. */
export const TRANSPORT_ERRORS: Record<string, string> = {
  insufficient_funds: "Bank mein itne paise nahi hain.",
  in_transit: "Aap pehle se raste mein ho.",
  no_bus: "Is time koi bus nahi. Board pe likha hai: 'Agli bus subah'.",
  not_on_route: "Yeh bus wahan nahi jaati.",
  fare_changed: "Agli bus doosri hai (AC/non-AC). Kiraya badal gaya, phir se dekho.",
  too_far: "Itni door nahi jaate.",
  not_at_station: "E-rickshaw metro station ke bahar milte hain.",
  no_vehicle: "Pehle gaadi to lo. OldX khol ke dekho.",
  has_vehicle: "Ek gaadi pehle se hai. Do ka parking kahan se laoge?",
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
