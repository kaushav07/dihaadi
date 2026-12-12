import { z } from "zod";
import data from "../../data/transport/vehicles.json";
import { gameMinutesBetween, realToGame } from "./clock";
import { parkingZone } from "./parking";
import { type Destination, mapPoint, rideKm } from "./ride";
import type { NcrMap } from "./schema/map";
import { type Place, placeKey } from "./travel";
import { seededRng } from "./world/random";

/**
 * The Player's own vehicle: a second-hand Activa, Splendor, Alto or WagonR bought off the OldX
 * app or a dealer. Driving is quicker than an auto, but burns fuel bought at real NCR prices,
 * needs parking, and risks challans (no helmet, red light, expired PUC or insurance, no
 * parking). Pure, so the Worker and the client agree; the Worker's figures are the ones charged.
 * Fuel is counted in thousandths of a litre (petrol) or of a kilo (CNG).
 */
export const VehicleModelSchema = z.enum(["activa", "splendor", "alto", "wagonr"]);
export type VehicleModel = z.infer<typeof VehicleModelSchema>;
export const OffenceSchema = z.enum([
  "no-helmet",
  "red-light",
  "puc-expired",
  "no-insurance",
  "no-parking",
  "no-licence",
  "no-rc",
]);
export type Offence = z.infer<typeof OffenceSchema>;
export const ParkingSchema = z.enum(["lot", "street"]);
export type Parking = z.infer<typeof ParkingSchema>;

const Model = z.object({
  name: z.string(),
  kind: z.enum(["two-wheeler", "car"]),
  fuel: z.enum(["petrol", "cng"]),
  /** Litres or kilos. */
  tank: z.number().positive(),
  kmPerUnit: z.number().positive(),
  price: z.number().int().positive(),
  insurance: z.number().int().positive(),
  puc: z.number().int().positive(),
  years: z.tuple([z.number().int(), z.number().int()]),
});
export type ModelSpec = z.infer<typeof Model>;
const Rates = z.object({
  home: z.number().int().min(0),
  standard: z.number().int().positive(),
  market: z.number().int().positive(),
  mall: z.number().int().positive(),
  cp: z.number().int().positive(),
});
const Facts = z.object({
  models: z.record(VehicleModelSchema, Model),
  /** A paid lot's fee for one visit, by vehicle kind and the place's parking zone. */
  parkingRates: z.object({ "two-wheeler": Rates, car: Rates }),
  fuelPrices: z.object({ petrol: z.record(z.string(), z.number()), cng: z.record(z.string(), z.number()) }),
  challans: z.record(OffenceSchema, z.object({ amount: z.number().int(), law: z.string(), label: z.string() })),
  helmetPrice: z.number().int().positive(),
  licence: z.object({
    learnerFee: z.number().int().positive(),
    drivingFee: z.number().int().positive(),
    questions: z.number().int().positive(),
    passMark: z.number().int().positive(),
    waitDays: z.number().int().positive(),
    learnerValidDays: z.number().int().positive(),
  }),
  rcTransferFee: z.object({ "two-wheeler": z.number().int().positive(), car: z.number().int().positive() }),
  towing: z.object({
    "two-wheeler": z.object({ tow: z.number().int().positive(), perDay: z.number().int().positive() }),
    car: z.object({ tow: z.number().int().positive(), perDay: z.number().int().positive() }),
    freeDays: z.number().int().min(0),
  }),
  validityDays: z.object({ puc: z.number().int(), insurance: z.number().int() }),
});
export const vehicleFacts = Facts.parse(data);
export const MODELS = vehicleFacts.models as Record<VehicleModel, ModelSpec>;
export const CHALLANS = vehicleFacts.challans as Record<Offence, { amount: number; law: string; label: string }>;
export const HELMET_PRICE = vehicleFacts.helmetPrice;
/** Game days a PUC certificate and a year's third-party insurance last. */
export const VALIDITY_DAYS = vehicleFacts.validityDays;

/** How many vehicles one Life may keep (a scooter, a car, and one more for the in-laws). */
export const MAX_VEHICLES = 3;

export type VehicleKind = ModelSpec["kind"];

/** How far one drive goes. */
export const DRIVE_RANGE_KM = 40;
/** Roads wind: drive kilometres are the straight line times this. */
export const DRIVE_ROAD_FACTOR = 1.2;
/** Thousandths of a litre or kilo in one. */
export const MILLI = 1000;

/** The Player's vehicle as the API returns it. Times are real UTC ms. */
export type VehicleState = {
  id: string;
  model: VehicleModel;
  year: number;
  /** Thousandths of a unit in the tank. */
  fuel: number;
  pucUntil: number;
  insuredUntil: number;
  helmet: boolean;
  boughtAt: number;
  /** Whether the RC is in the Player's name yet. */
  rcTransferred: boolean;
  /** When the towing crane took it; null while the Player has it. */
  impoundedAt: number | null;
};

export type Challan = { id: string; offence: Offence; amount: number; issuedAt: number; paidAt: number | null };

export function tankMilli(model: VehicleModel): number {
  return Math.round(MODELS[model].tank * MILLI);
}

type MapPart = Pick<NcrMap, "stations" | "areas" | "hubs" | "cities">;

/** The city a place is in: a hub's or Home's own, else the nearest city centre to the station. */
export function cityOf(map: MapPart, place: Place, homeAreaId: string): string {
  if (place.kind === "hub") {
    const hub = map.hubs.find((h) => h.id === place.id);
    if (hub) return hub.cityId;
  }
  if (place.kind === "home" || place.kind === "area") {
    const area = map.areas.find((a) => a.id === (place.kind === "area" ? place.id : homeAreaId));
    if (area) return area.cityId;
  }
  const at = mapPoint(map, place, homeAreaId);
  if (!at) return "delhi";
  const nearest = [...map.cities].sort(
    (a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y),
  )[0];
  return nearest?.id ?? "delhi";
}

/** Rupees a litre (petrol) or kilo (CNG) in a city; Delhi's if the city has no price. */
export function fuelPrice(fuel: "petrol" | "cng", cityId: string): number {
  const prices = vehicleFacts.fuelPrices[fuel];
  return prices[cityId] ?? (prices.delhi as number);
}

/** What topping up to a full tank costs, in whole rupees (rounded up, as pumps do), and how much goes in. */
export function fillUp(model: VehicleModel, fuel: number, cityId: string): { milli: number; rupees: number } {
  const milli = Math.max(0, tankMilli(model) - fuel);
  const spec = MODELS[model];
  return { milli, rupees: Math.ceil((milli / MILLI) * fuelPrice(spec.fuel, cityId)) };
}

/** How much fuel `rupees` buys, capped at what fits in the tank. */
export function fuelFor(model: VehicleModel, fuel: number, cityId: string, rupees: number): number {
  const spec = MODELS[model];
  const bought = Math.floor((rupees / fuelPrice(spec.fuel, cityId)) * MILLI);
  return Math.min(bought, Math.max(0, tankMilli(model) - fuel));
}

export function driveKm(map: MapPart, from: Place, to: Place, homeAreaId: string): number | null {
  const km = rideKm(map, from, to, homeAreaId);
  return km === null ? null : Math.round(km * DRIVE_ROAD_FACTOR * 10) / 10;
}

/** The most stations the drive list offers, nearest first, besides Home and every hub in range. */
export const DRIVE_MAX_STATIONS = 12;

/**
 * Where the Player can drive from here: Home and every work hub within {@link DRIVE_RANGE_KM}
 * road km, and the nearest stations, nearest first. Wider than a cab's list: your own wheels go
 * as far as the API allows.
 */
export function driveDestinations(map: MapPart, from: Place, homeAreaId: string): Destination[] {
  const here = placeKey(from);
  const out: Destination[] = [];
  const stations: Destination[] = [];
  const consider = (place: Place, list: Destination[]) => {
    if (placeKey(place) === here) return;
    const km = driveKm(map, from, place, homeAreaId);
    if (km !== null && km <= DRIVE_RANGE_KM) list.push({ place, km });
  };
  consider({ kind: "home" }, out);
  for (const h of map.hubs) consider({ kind: "hub", id: h.id }, out);
  for (const s of map.stations) consider({ kind: "station", id: s.id }, stations);
  stations.sort((a, b) => a.km - b.km);
  return [...out, ...stations.slice(0, DRIVE_MAX_STATIONS)].sort((a, b) => a.km - b.km);
}

/** Fuel a drive burns, in thousandths, rounded up. */
export function fuelNeeded(model: VehicleModel, km: number): number {
  return Math.ceil((km / MODELS[model].kmPerUnit) * MILLI);
}

/** World Clock minutes: a two-wheeler weaves through at about 25 km/h, a car crawls at 20 like an auto. */
export function driveMinutes(model: VehicleModel, km: number): number {
  return MODELS[model].kind === "two-wheeler" ? Math.round(2 + km * 2.4) : Math.round(3 + km * 3);
}

/** The lot fee for parking at `to`: dearer at markets, malls and CP, free at Home; the street is free. */
export function parkingFee(model: VehicleModel, parking: Parking, to: Place): number {
  return parking === "lot" ? vehicleFacts.parkingRates[MODELS[model].kind][parkingZone(to)] : 0;
}

/** Chances of being stopped for each offence on one drive. */
export const CHALLAN_ODDS: Record<Offence, number> = {
  "no-helmet": 0.4,
  "red-light": 0.05,
  "puc-expired": 0.25,
  "no-insurance": 0.2,
  "no-parking": 0.3,
  "no-licence": 0.25,
  "no-rc": 0.15,
};

/**
 * The challans one drive picks up, seeded (who, where to, which game hour) so retrying the
 * same drive gives the same answer: no helmet on a two-wheeler, the odd red light, an expired
 * PUC or insurance, no licence or an RC still in the seller's name at a checkpoint, and the
 * towing crane for street parking (a "no-parking" challan means the vehicle was towed).
 */
export function driveChallans(opts: {
  seed: string;
  model: VehicleModel;
  helmet: boolean;
  pucValid: boolean;
  insured: boolean;
  parking: Parking;
  /** Holds a licence for this kind of vehicle. */
  licensed: boolean;
  rcTransferred: boolean;
}): Offence[] {
  const rng = seededRng(opts.seed);
  const out: Offence[] = [];
  const roll = (offence: Offence, applies: boolean) => {
    const hit = rng.next() < CHALLAN_ODDS[offence];
    if (applies && hit) out.push(offence);
  };
  roll("no-helmet", MODELS[opts.model].kind === "two-wheeler" && !opts.helmet);
  roll("red-light", true);
  roll("puc-expired", !opts.pucValid);
  roll("no-insurance", !opts.insured);
  roll("no-parking", opts.parking === "street");
  roll("no-licence", !opts.licensed);
  roll("no-rc", !opts.rcTransferred);
  return out;
}

export function driveSeed(playerId: string, from: Place, to: Place, gameDay: string, hour: number): string {
  return `drive|${playerId}|${placeKey(from)}|${placeKey(to)}|${gameDay}|${hour}`;
}

/** One second-hand vehicle for sale on OldX (or at a dealer, a little dearer with papers in order). */
export type Listing = {
  id: string;
  model: VehicleModel;
  year: number;
  price: number;
  km: number;
  seller: "owner" | "dealer";
  /** Game days left on the PUC and the insurance; 0 means expired. */
  pucDays: number;
  insuranceDays: number;
  /** Thousandths of a unit left in the tank. */
  fuel: number;
  /** A dealer hands over the RC in your name; an owner leaves the transfer to you. */
  rcTransferred: boolean;
  note: string;
};

const OWNER_NOTES = [
  "Single owner, lady driven. (Uncle chalata tha.)",
  "Urgent sale, going abroad. Price thoda negotiable.",
  "Showroom condition. Bas thoda scratch hai.",
  "Papers clear. Challan? Wo dekh lena.",
  "No dealers please. Dealers: 'Bhai, last kitna?'",
];
const DEALER_NOTES = [
  "Certified pre-owned. 6 months warranty*. *Conditions apply.",
  "Fresh PUC aur insurance ke saath. Kagaz poore.",
  "Easy EMI available. Aadhaar laao, gaadi le jao.",
];

/** A game week's listings: the same week always shows the same six. */
export function listingsFor(week: string): Listing[] {
  const rng = seededRng(`oldx|${week}`);
  const models = VehicleModelSchema.options;
  return Array.from({ length: 6 }, (_, i) => {
    const model = models[i % models.length] as VehicleModel;
    const spec = MODELS[model];
    const dealer = rng.chance(0.35);
    const year = rng.int(spec.years[0], spec.years[1]);
    const price = Math.round((spec.price * (0.85 + rng.next() * 0.3) * (dealer ? 1.1 : 1)) / 500) * 500;
    return {
      id: `${week}-${i}`,
      model,
      year,
      price,
      km: rng.int(18, 70) * 1000,
      seller: dealer ? "dealer" : "owner",
      pucDays: dealer ? VALIDITY_DAYS.puc : rng.chance(0.4) ? 0 : rng.int(5, 90),
      insuranceDays: dealer ? VALIDITY_DAYS.insurance : rng.chance(0.3) ? 0 : rng.int(10, 200),
      fuel: Math.round(tankMilli(model) * (0.05 + rng.next() * 0.2)),
      rcTransferred: dealer,
      note: dealer ? rng.pick(DEALER_NOTES) : rng.pick(OWNER_NOTES),
    };
  });
}

/**
 * The listings still for sale to this Player: an ad they bought from is gone. Their vehicle ids
 * end in the listing's id (`${playerId}:${listingId}`).
 */
export function unsoldListings(listings: Listing[], owned: { id: string }[]): Listing[] {
  return listings.filter((l) => !owned.some((v) => v.id.endsWith(`:${l.id}`)));
}

/** The game week a moment falls in, as `year-month-week`, for listings. */
export function listingWeek(t: { year: number; month: number; day: number }): string {
  return `${t.year}-${t.month}-${Math.floor((t.day - 1) / 7)}`;
}

/**
 * The week's listings less the one the Player bought this week (each listing is a different
 * model, so model and year find it): that gaadi stands in their parking now, not on OldX.
 */
export function listingsLeft(
  listings: Listing[],
  week: string,
  owned: readonly { model: VehicleModel; year: number; boughtWeek: string }[],
): Listing[] {
  const sold = owned.filter((o) => o.boughtWeek === week);
  return listings.filter((l) => !sold.some((o) => o.model === l.model && o.year === l.year));
}

/** What a buyer on OldX pays straight away: a haggle off the value. */
export const RESALE_HAGGLE = 0.9;
/** Value lost per game month owned. */
export const RESALE_MONTHLY_DROP = 0.015;
/** Value lost per challan on its record (paid or not), and the most that can take off. */
export const RESALE_CHALLAN_DROP = 0.03;
export const RESALE_CHALLAN_CAP = 0.15;
/** The value never falls below this share of the price paid: a running gaadi always sells. */
export const RESALE_FLOOR = 0.3;

export type ResaleQuote = {
  /** The fair used price, whole rupees, a multiple of ₹500. */
  value: number;
  /** Unpaid challans, cleared out of the sale. */
  challansDue: number;
  /** What reaches the bank: value less challans; negative means the sale cannot go through. */
  net: number;
};

/**
 * A fair used price for the Player's vehicle: the price paid (or the model's going rate for old
 * rows), less a haggle, 1.5% a game month owned and 3% per challan (at most 15%), never under
 * 30% of the price. Unpaid challans are paid out of the sale.
 */
export function resaleQuote(opts: {
  model: VehicleModel;
  paid: number;
  boughtAt: number;
  now: number;
  challans: { amount: number; paidAt: number | null }[];
}): ResaleQuote {
  const base = opts.paid > 0 ? opts.paid : MODELS[opts.model].price;
  const from = realToGame(opts.boughtAt);
  const to = realToGame(Math.max(opts.now, opts.boughtAt));
  const months = Math.max(0, to.year * 12 + to.month - (from.year * 12 + from.month));
  const age = Math.max(0, 1 - RESALE_MONTHLY_DROP * months);
  const record = 1 - Math.min(RESALE_CHALLAN_CAP, RESALE_CHALLAN_DROP * opts.challans.length);
  const factor = Math.max(RESALE_FLOOR, RESALE_HAGGLE * age * record);
  const value = Math.floor((base * factor) / 500) * 500;
  const challansDue = opts.challans.filter((c) => c.paidAt === null).reduce((s, c) => s + c.amount, 0);
  return { value, challansDue, net: value - challansDue };
}

/** The RTO's fee to put a second-hand vehicle's RC in the Player's name. */
export function rcTransferFee(model: VehicleModel): number {
  return vehicleFacts.rcTransferFee[MODELS[model].kind];
}

/**
 * What it costs to get a towed vehicle back from the pound: the towing charge, plus custody for
 * every whole game day past the free ones (48 hours in Delhi).
 */
export function impoundDue(model: VehicleModel, impoundedAt: number, now: number): number {
  const rates = vehicleFacts.towing[MODELS[model].kind];
  const days = Math.floor(gameMinutesBetween(impoundedAt, now) / (24 * 60));
  return rates.tow + rates.perDay * Math.max(0, days - vehicleFacts.towing.freeDays);
}

/** The learner's licence: the LL and its online test (₹150 + ₹50). */
export const LEARNER_FEE = vehicleFacts.licence.learnerFee;
/** The driving licence: the DL, its smart card and the driving test slot, about ₹1,000. */
export const DRIVING_FEE = vehicleFacts.licence.drivingFee;

/** One question of the licence test: a road rule and its options; `answer` is the right option's index. */
export type LicenceQuestion = { id: string; text: string; options: string[]; answer: number };

/** The question bank of the learner's licence test (Sarathi-style road rules and signs). */
export const LICENCE_QUESTIONS: LicenceQuestion[] = [
  {
    id: "red-blink",
    text: "Signal pe blinking red light ka matlab?",
    options: ["Ruko, dekho, phir chalo", "Speed badhao", "Horn bajao aur niklo"],
    answer: 0,
  },
  {
    id: "zebra",
    text: "Zebra crossing pe koi chal raha hai. Aap?",
    options: ["Horn bajao", "Ruk jao, unhe jaane do", "Side se nikal lo"],
    answer: 1,
  },
  {
    id: "overtake",
    text: "Overtake kis taraf se karte hain?",
    options: ["Left se", "Jidhar jagah mile", "Right se"],
    answer: 2,
  },
  {
    id: "ambulance",
    text: "Peeche ambulance siren baja rahi hai.",
    options: ["Left hokar raasta do", "Uske aage chalo, fast", "Brake maar do"],
    answer: 0,
  },
  {
    id: "hospital-sign",
    text: "Hospital ke paas ka sign: horn pe cross. Matlab?",
    options: ["Horn zaroor bajao", "Horn mana hai", "Hospital band hai"],
    answer: 1,
  },
  {
    id: "drunk",
    text: "Do peg ke baad gaadi chalana?",
    options: ["Dheere chalao toh theek", "Bilkul nahi: s.185 challan aur jail", "Raat ko chalta hai"],
    answer: 1,
  },
  {
    id: "one-way",
    text: "No entry sign ke andar jaana hai, bas 100 metre.",
    options: ["Jaldi jaldi nikal jao", "Ulta chal ke", "Ghoom ke sahi raaste se jao"],
    answer: 2,
  },
  {
    id: "school",
    text: "School zone mein speed?",
    options: ["Kam, bachche ho sakte hain", "Normal", "Tez, jaldi nikal jao"],
    answer: 0,
  },
  {
    id: "red-octagon",
    text: "Laal octagon wala sign (STOP) dikha. Aap?",
    options: ["Slow karke niklo", "Poora ruko, phir dekh ke chalo", "Horn bajao"],
    answer: 1,
  },
  {
    id: "triangle",
    text: "Laal border wala ulta triangle sign: matlab?",
    options: ["Give way: aage wali traffic ko pehle jaane do", "Parking", "Petrol pump aage"],
    answer: 0,
  },
  {
    id: "circle-p-cross",
    text: "Gol sign mein 'P' pe laal cross. Matlab?",
    options: ["Paid parking", "Parking yahan mana hai", "Police station"],
    answer: 1,
  },
  {
    id: "blue-circle",
    text: "Neele gol sign mein safed teer seedha upar. Matlab?",
    options: ["Sirf seedha jaana hai (compulsory ahead)", "One-way khatam", "U-turn allowed"],
    answer: 0,
  },
  {
    id: "u-turn-cross",
    text: "U-turn ke teer pe laal cross. Aapko peeche mudna hai.",
    options: ["Jaldi se mud lo", "Aage jahan allowed ho wahan se mudo", "Reverse karke jao"],
    answer: 1,
  },
  {
    id: "amber",
    text: "Signal peela (amber) ho gaya, aap stop line se door ho.",
    options: ["Speed badha ke niklo", "Rukne ki taiyaari karo", "Horn bajao"],
    answer: 1,
  },
  {
    id: "helmet",
    text: "Two-wheeler pe helmet kisko pehenna zaroori hai?",
    options: ["Sirf chalane wale ko", "Chalane wale aur peeche baithne wale dono ko", "Highway pe hi"],
    answer: 1,
  },
  {
    id: "seatbelt",
    text: "Car mein seat belt?",
    options: ["Sirf driver", "Aage ke dono", "Sab, aage aur peeche"],
    answer: 2,
  },
  {
    id: "phone",
    text: "Chalate hue phone pe baat karni hai.",
    options: ["Speaker pe kar lo", "Side mein rok ke karo", "Ek haath se chala lo"],
    answer: 1,
  },
  {
    id: "lane-left",
    text: "Left turn lena hai. Kaunsi lane?",
    options: ["Right lane", "Beech ki lane", "Left lane, indicator de ke"],
    answer: 2,
  },
  {
    id: "night-dip",
    text: "Raat ko saamne se gaadi aa rahi hai. Headlight?",
    options: ["High beam on rakho", "Dipper (low beam) karo", "Light band kar do"],
    answer: 1,
  },
  {
    id: "roundabout",
    text: "Gol chakkar (roundabout) pe pehle kaun jaayega?",
    options: ["Jo chakkar mein pehle se hai, right se aane wala", "Jo zyada tez hai", "Jo horn bajaye"],
    answer: 0,
  },
  {
    id: "documents",
    text: "Gaadi chalate waqt saath kya hona chahiye (DigiLocker bhi chalega)?",
    options: ["Sirf Aadhaar", "DL, RC, insurance aur PUC", "Kuch nahi"],
    answer: 1,
  },
  {
    id: "l-plate",
    text: "Learner's licence pe chala rahe ho. Zaroori kya hai?",
    options: ["Gaadi pe 'L' board aur saath mein licence wala", "Kuch nahi", "Sirf raat ko chalana"],
    answer: 0,
  },
];

/** The questions one sitting of the test asks, seeded so a retry the same game day asks the same. */
export function licenceTest(seed: string): LicenceQuestion[] {
  const rng = seededRng(`licence|${seed}`);
  return rng.shuffle([...LICENCE_QUESTIONS]).slice(0, vehicleFacts.licence.questions);
}

/** Whether `answers` (option indexes, by question id) pass the test. */
export function passesLicence(questions: LicenceQuestion[], answers: Record<string, number>): boolean {
  const right = questions.filter((q) => answers[q.id] === q.answer).length;
  return right >= vehicleFacts.licence.passMark;
}
