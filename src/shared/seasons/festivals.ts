import type { GameDay } from "./weather";

/**
 * Delhi's festivals on the World Clock's calendar. Fixed-date ones keep their dates; the moving
 * ones (Lohri/Sankranti, Holi, both Eids, Dussehra, Karva Chauth, Diwali, Bhai Dooj, Chhath,
 * Gurpurab) use researched real dates for 2026-2040 and, for other game years, repeat that
 * fifteen-year run, so they always land in the right weeks. Navratri and Durga Puja are worked
 * out from Dussehra.
 */
export const FESTIVAL_IDS = [
  "new-year",
  "lohri",
  "republic-day",
  "holi",
  "eid",
  "bakrid",
  "navratri",
  "durga-puja",
  "dussehra",
  "karva-chauth",
  "diwali",
  "bhai-dooj",
  "chhath",
  "gurpurab",
  "christmas",
] as const;

export type FestivalId = (typeof FESTIVAL_IDS)[number];

export function isFestivalId(s: string): s is FestivalId {
  return (FESTIVAL_IDS as readonly string[]).includes(s);
}

/** How the street dresses up. The client draws each with a few tiles and tints. */
export type Decor =
  | "kites"
  | "colours"
  | "tiranga"
  | "lanterns"
  | "pandal"
  | "effigy"
  | "diyas"
  | "lights"
  | "marigold"
  | "ghat"
  | "langar"
  | "stars";

export type OfficeDay = "holiday" | "half-day";

export type Festival = {
  id: FestivalId;
  name: string;
  emoji: string;
  /** Said once on arriving in a street during the festival. */
  greeting: string;
  /** Things people in the street say. */
  lines: string[];
  decor: Decor[];
  /** Offices on a day of the festival, by day (0 = the first day). */
  office: Partial<Record<number, OfficeDay>>;
  /** Fraction off goods in shops and malls ("Diwali sale!"). */
  sale: number;
  /** The hawker who turns up for it (a key of `vendors` in data/shop/catalog.json). */
  stall: string;
  /** Places where it is celebrated most (place keys): the big decor goes up there. */
  centres: string[];
};

export const FESTIVALS: Record<FestivalId, Festival> = {
  "new-year": {
    id: "new-year",
    name: "New Year",
    emoji: "🎉",
    greeting: "Happy New Year! Resolution: is saal gym. (Kal se.)",
    lines: [
      "Party kahan hai? CP mein toh parking hi nahi milegi.",
      "Naya saal, wahi traffic. Phir bhi, mubarak ho!",
      "Resolution likh liya? Main toh har saal wahi copy-paste karta hoon.",
    ],
    decor: ["lights", "stars"],
    office: { 0: "half-day", 1: "holiday" },
    sale: 0.1,
    stall: "Cake Wala",
    centres: ["hub:connaught-place"],
  },
  lohri: {
    id: "lohri",
    name: "Lohri & Makar Sankranti",
    emoji: "🪁",
    greeting: "Lohri di lakh lakh vadhaiyan! Kal Sankranti, chhat pe patang.",
    lines: [
      "Sundar mundriye, ho! Aag mein rewri daalo, sab milke gao.",
      "Kal chhat pe aana. Wo kaali patang? Kaat ke dikhaunga.",
      "Gajak, rewri, moongphali. Lohri ka full combo.",
      "Bo kaata! ...Arre meri hi kat gayi.",
    ],
    decor: ["kites"],
    office: { 0: "half-day" },
    sale: 0.05,
    stall: "Patang Wala",
    centres: ["hub:chandni-chowk", "area:patel-nagar"],
  },
  "republic-day": {
    id: "republic-day",
    name: "Republic Day",
    emoji: "🇮🇳",
    greeting: "Happy Republic Day! Kartavya Path ki taraf roads band hain, parade chal rahi hai.",
    lines: [
      "Parade dekhi? Wo jets ka flypast! Rongte khade ho gaye.",
      "Kartavya Path ke paas sab band hai. Metro le lo, wahi sahi hai.",
      "Jhanda chhota wala lo, ₹20 ka. Shaam ko gaadi pe lagana.",
    ],
    decor: ["tiranga"],
    office: { 0: "holiday" },
    sale: 0.15,
    stall: "Jhande Wala",
    centres: ["station:central-secretariat"],
  },
  holi: {
    id: "holi",
    name: "Holi",
    emoji: "🎨",
    greeting: "Bura na mano, Holi hai! Office aaj jaldi chhutega.",
    lines: [
      "Gulal laga ke hi jaane dunga! Bas thoda sa. Thoda sa!",
      "Gujiya khao, thandai piyo. Thandai mein kya hai? Mat poochho.",
      "Safed kapde pehen ke kyun aaye ho? Ab toh rang lagega hi.",
      "Holika dahan kal raat tha, aaj sirf rang aur pyaar.",
    ],
    decor: ["colours"],
    office: { 0: "half-day", 1: "holiday" },
    sale: 0.1,
    stall: "Gujiya Wala",
    centres: [],
  },
  eid: {
    id: "eid",
    name: "Eid ul-Fitr",
    emoji: "🌙",
    greeting: "Eid Mubarak! Jama Masjid ki galiyon mein sewaiyan aur sheer khurma.",
    lines: [
      "Eid Mubarak! Ghar aana, ammi ne sheer khurma banaya hai.",
      "Eidi mili? Bade log hamesha ₹500 ka note dete hain, bachpan se dekha hai.",
      "Jama Masjid ke paas raunak dekhni hai toh shaam ko aana.",
    ],
    decor: ["lanterns"],
    office: { 0: "holiday" },
    sale: 0.1,
    stall: "Sewaiyan Wala",
    centres: ["station:jama-masjid", "hub:chandni-chowk"],
  },
  bakrid: {
    id: "bakrid",
    name: "Bakrid",
    emoji: "🌙",
    greeting: "Eid al-Adha Mubarak! Purani Dilli mein aaj daawat hi daawat.",
    lines: [
      "Bakrid Mubarak! Shaam ko aana, khana yahin khaana hai.",
      "Aaj Jama Masjid pe namaz ke baad poora mohalla mil raha hai.",
      "Padosiyon ko hissa bhejna hai, phir rishtedaaron ko. Din bhar ka kaam hai.",
    ],
    decor: ["lanterns"],
    office: { 0: "holiday" },
    sale: 0.05,
    stall: "Sewaiyan Wala",
    centres: ["station:jama-masjid", "hub:chandni-chowk"],
  },
  navratri: {
    id: "navratri",
    name: "Navratri",
    emoji: "🪔",
    greeting: "Navratri shuru! Aaj kuttu ki puri, kal sabudana. Garba kahan hai?",
    lines: [
      "Nau din ka vrat hai. Canteen wale bhaiya ne vrat thali shuru kar di.",
      "Dandiya night ka pass mil gaya? Main toh sirf dekhne jaata hoon. (Nachta hoon.)",
      "Jai Mata Di! Aaj kaunsa rang pehenna hai? Group pe daala tha.",
    ],
    decor: ["marigold"],
    office: { 7: "half-day" },
    sale: 0.1,
    stall: "Vrat Wala",
    centres: ["area:kalkaji"],
  },
  "durga-puja": {
    id: "durga-puja",
    name: "Durga Puja",
    emoji: "🥁",
    greeting: "Shubho Pujo! CR Park ke pandal raat bhar jagmag hain.",
    lines: [
      "CR Park ka Mela Ground wala pandal dekha? Dhaak ki awaaz, uff.",
      "Bhog ki khichdi aur labra. Line lambi hai par worth hai.",
      "Pandal hopping ka plan: chaar pandal, do fish fry, ek mishti doi.",
    ],
    decor: ["pandal", "marigold"],
    office: {},
    sale: 0.1,
    stall: "Mishti Wala",
    centres: ["area:kalkaji"],
  },
  dussehra: {
    id: "dussehra",
    name: "Dussehra",
    emoji: "🏹",
    greeting: "Happy Dussehra! Ramlila Maidan mein aaj Ravan jalega.",
    lines: [
      "Is saal Ravan 80 foot ka hai! Pichhle saal wala 75 ka tha.",
      "Ramlila mein Hanuman ji ka role Sharma ji ka beta karta hai. Kamaal karta hai.",
      "Burai pe achhai ki jeet. Aur jalebi pe meri.",
    ],
    decor: ["effigy", "marigold"],
    office: { 0: "holiday" },
    sale: 0.15,
    stall: "Jalebi Wala",
    centres: ["hub:chandni-chowk", "hub:ito"],
  },
  "karva-chauth": {
    id: "karva-chauth",
    name: "Karva Chauth",
    emoji: "🌕",
    greeting: "Karva Chauth hai. Aaj sab chaand ka wait kar rahe hain. Office bhi jaldi chhutega.",
    lines: [
      "Chaand nikla kya? Chhat pe sab chhalni leke khade hain.",
      "Mehendi wale bhaiya ke paas teen ghante ki line hai.",
      "Sargi subah 4 baje khayi thi. Ab bas chaand.",
    ],
    decor: ["marigold"],
    office: { 0: "half-day" },
    sale: 0.1,
    stall: "Mehendi Wali",
    centres: [],
  },
  diwali: {
    id: "diwali",
    name: "Diwali",
    emoji: "🪔",
    greeting: "Happy Diwali! Diye, ladiyan, mithai ke dibbe. Diwali sale bhi chalu!",
    lines: [
      "Mithai ka dibba boss ke liye liya? Kaju katli wala, soan papdi nahi.",
      "Ladiyan lag gayi? Humari building sabse zyada chamak rahi hai.",
      "Diwali sale mein TV 40% off. Mera bonus 100% off.",
      "Rangoli banayi hai, please uspe mat chalna.",
    ],
    decor: ["diyas", "lights", "marigold"],
    office: { 1: "half-day", 2: "holiday" },
    sale: 0.25,
    stall: "Mithai Wala",
    centres: [],
  },
  "bhai-dooj": {
    id: "bhai-dooj",
    name: "Bhai Dooj",
    emoji: "🧿",
    greeting: "Bhai Dooj! Tikka lagwao, gift do. Gift ka budget bata do pehle hi.",
    lines: [
      "Didi ne tikka lagaya, maine gift card diya. Win-win.",
      "Behen ke ghar jaana hai, Noida. Traffic ka bhi tikka ho gaya.",
    ],
    decor: ["diyas"],
    office: { 0: "half-day" },
    sale: 0.1,
    stall: "Mithai Wala",
    centres: [],
  },
  chhath: {
    id: "chhath",
    name: "Chhath",
    emoji: "🌅",
    greeting: "Chhath Puja! Yamuna ke ghat pe arghya, thekua ka prasad.",
    lines: [
      "Shaam ko ghat pe dooba suraj, subah ugta suraj. Dono ko arghya.",
      "Thekua khaoge? Maa ne banaya hai, gud wala.",
      "Kaanch hi baans ke bahangiya... gaana sun ke ghar yaad aa gaya.",
    ],
    decor: ["ghat", "diyas"],
    office: { 0: "holiday" },
    sale: 0.05,
    stall: "Thekua Wali",
    centres: ["station:yamuna-bank", "hub:ito"],
  },
  gurpurab: {
    id: "gurpurab",
    name: "Gurpurab",
    emoji: "🙏",
    greeting: "Gurpurab di lakh lakh vadhaiyan! Bangla Sahib mein langar, sab ke liye.",
    lines: [
      "Bangla Sahib ka langar khaya hai? Wahan koi bhookha nahi jaata.",
      "Sar dhak ke andar jaana. Rumaal nahi hai toh wahin mil jaayega.",
      "Seva karne chaloge? Bartan dhone mein bhi sukoon hai.",
    ],
    decor: ["langar", "lights"],
    office: { 0: "holiday" },
    sale: 0.05,
    stall: "Prasad Wala",
    centres: ["station:shivaji-stadium", "station:patel-chowk"],
  },
  christmas: {
    id: "christmas",
    name: "Christmas",
    emoji: "🎄",
    greeting: "Merry Christmas! Khan Market aur CP mein lights dekhne chalo.",
    lines: [
      "Khan Market ki lights dekhi? Coffee ₹400 ki, lights free.",
      "Plum cake ka dibba office le jaana. Sab khush.",
      "Santa ki topi ₹50 ki. Delhi ki thand mein kaam bhi aati hai.",
    ],
    decor: ["stars", "lights"],
    office: { 1: "holiday" },
    sale: 0.1,
    stall: "Cake Wala",
    centres: ["station:khan-market", "hub:connaught-place"],
  },
};

/** A month and day, as written in the table below. */
type MonthDay = `${number}-${number}`;

/**
 * One real year's moving festivals (month-day). Eid ul-Fitr and Eid al-Adha drift 11 days a
 * year through the Gregorian calendar, so a year can have two of either (or, the year after,
 * none of the one that fell in the previous December: never in 2026-2040).
 */
type LunarYear = {
  sankranti: MonthDay;
  holi: MonthDay;
  eid: MonthDay[];
  bakrid: MonthDay[];
  dussehra: MonthDay;
  karvaChauth: MonthDay;
  diwali: MonthDay;
  bhaiDooj: MonthDay;
  chhath: MonthDay;
  gurpurab: MonthDay;
};

/**
 * Real dates for 2026-2040 (timeanddate.com's India holiday lists; Gurpurab from qppstudio.net
 * and Drik Panchang to 2036, then the Kartik full moon). Sources are in
 * .claude/notes/seasons-festivals.md. Islamic dates are the tentative moon-sighting ones.
 */
const LUNAR: Readonly<Record<number, LunarYear>> = {
  2026: {
    sankranti: "1-14",
    holi: "3-4",
    eid: ["3-21"],
    bakrid: ["5-28"],
    dussehra: "10-20",
    karvaChauth: "10-29",
    diwali: "11-8",
    bhaiDooj: "11-11",
    chhath: "11-15",
    gurpurab: "11-24",
  },
  2027: {
    sankranti: "1-14",
    holi: "3-22",
    eid: ["3-10"],
    bakrid: ["5-17"],
    dussehra: "10-9",
    karvaChauth: "10-18",
    diwali: "10-29",
    bhaiDooj: "10-31",
    chhath: "11-4",
    gurpurab: "11-14",
  },
  2028: {
    sankranti: "1-15",
    holi: "3-11",
    eid: ["2-27"],
    bakrid: ["5-6"],
    dussehra: "9-27",
    karvaChauth: "10-7",
    diwali: "10-17",
    bhaiDooj: "10-19",
    chhath: "10-23",
    gurpurab: "11-2",
  },
  2029: {
    sankranti: "1-14",
    holi: "3-1",
    eid: ["2-15"],
    bakrid: ["4-25"],
    dussehra: "10-16",
    karvaChauth: "10-26",
    diwali: "11-5",
    bhaiDooj: "11-7",
    chhath: "11-11",
    gurpurab: "11-21",
  },
  2030: {
    sankranti: "1-14",
    holi: "3-20",
    eid: ["2-5"],
    bakrid: ["4-14"],
    dussehra: "10-6",
    karvaChauth: "10-15",
    diwali: "10-26",
    bhaiDooj: "10-28",
    chhath: "11-1",
    gurpurab: "11-10",
  },
  2031: {
    sankranti: "1-15",
    holi: "3-9",
    eid: ["1-25"],
    bakrid: ["4-3"],
    dussehra: "10-25",
    karvaChauth: "11-2",
    diwali: "11-14",
    bhaiDooj: "11-16",
    chhath: "11-20",
    gurpurab: "11-28",
  },
  2032: {
    sankranti: "1-15",
    holi: "3-27",
    eid: ["1-15"],
    bakrid: ["3-22"],
    dussehra: "10-14",
    karvaChauth: "10-21",
    diwali: "11-2",
    bhaiDooj: "11-4",
    chhath: "11-9",
    gurpurab: "11-17",
  },
  2033: {
    sankranti: "1-14",
    holi: "3-16",
    eid: ["1-3", "12-24"],
    bakrid: ["3-12"],
    dussehra: "10-3",
    karvaChauth: "10-11",
    diwali: "10-22",
    bhaiDooj: "10-25",
    chhath: "10-29",
    gurpurab: "11-6",
  },
  2034: {
    sankranti: "1-14",
    holi: "3-5",
    eid: ["12-13"],
    bakrid: ["3-2"],
    dussehra: "10-22",
    karvaChauth: "10-30",
    diwali: "11-10",
    bhaiDooj: "11-12",
    chhath: "11-17",
    gurpurab: "11-26",
  },
  2035: {
    sankranti: "1-15",
    holi: "3-24",
    eid: ["12-2"],
    bakrid: ["2-19"],
    dussehra: "10-11",
    karvaChauth: "10-20",
    diwali: "10-30",
    bhaiDooj: "11-1",
    chhath: "11-6",
    gurpurab: "11-15",
  },
  2036: {
    sankranti: "1-15",
    holi: "3-12",
    eid: ["11-20"],
    bakrid: ["2-8"],
    dussehra: "9-29",
    karvaChauth: "10-8",
    diwali: "10-18",
    bhaiDooj: "10-21",
    chhath: "10-25",
    gurpurab: "11-4",
  },
  2037: {
    sankranti: "1-14",
    holi: "3-2",
    eid: ["11-9"],
    bakrid: ["1-27"],
    dussehra: "10-18",
    karvaChauth: "10-27",
    diwali: "11-7",
    bhaiDooj: "11-8",
    chhath: "11-13",
    gurpurab: "11-22",
  },
  2038: {
    sankranti: "1-14",
    holi: "3-21",
    eid: ["10-30"],
    bakrid: ["1-17"],
    dussehra: "10-7",
    karvaChauth: "10-16",
    diwali: "10-27",
    bhaiDooj: "10-29",
    chhath: "11-2",
    gurpurab: "11-11",
  },
  2039: {
    sankranti: "1-15",
    holi: "3-11",
    eid: ["10-20"],
    bakrid: ["1-6", "12-27"],
    dussehra: "10-26",
    karvaChauth: "11-4",
    diwali: "11-15",
    bhaiDooj: "11-17",
    chhath: "11-21",
    gurpurab: "11-30",
  },
  2040: {
    sankranti: "1-15",
    holi: "3-29",
    eid: ["10-8"],
    bakrid: ["12-15"],
    dussehra: "10-15",
    karvaChauth: "10-23",
    diwali: "11-4",
    bhaiDooj: "11-6",
    chhath: "11-10",
    gurpurab: "11-18",
  },
};
/** The researched years; outside them the calendar repeats this run as a cycle. */
export const LUNAR_FIRST_YEAR = 2026;
export const LUNAR_LAST_YEAR = 2040;

/** The table year whose moving dates a game year uses: itself if researched, else its place in the cycle. */
export function lunarYearFor(year: number): number {
  const n = LUNAR_LAST_YEAR - LUNAR_FIRST_YEAR + 1;
  return LUNAR_FIRST_YEAR + ((((year - LUNAR_FIRST_YEAR) % n) + n) % n);
}

/** One festival's run of days in a year. */
export type FestivalSpan = { id: FestivalId; start: GameDay; days: number };

function shift(d: GameDay, days: number): GameDay {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day + days);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

function dayNumber(d: GameDay): number {
  const t = new Date(0);
  t.setUTCFullYear(d.year, d.month - 1, d.day);
  return Math.round(t.getTime() / 86_400_000);
}

const spanCache = new Map<number, FestivalSpan[]>();

/** Every festival that starts in a game year, in calendar order. */
export function festivalCalendar(year: number): FestivalSpan[] {
  const cached = spanCache.get(year);
  if (cached) return cached;
  const lunar = LUNAR[lunarYearFor(year)] as LunarYear;
  const on = (md: MonthDay): GameDay => {
    const [month, day] = md.split("-").map(Number) as [number, number];
    return { year, month, day };
  };
  const dussehra = on(lunar.dussehra);
  const diwali = on(lunar.diwali);
  const spans: FestivalSpan[] = [
    // Lohri is the night before Makar Sankranti; the kites fly on both.
    { id: "lohri", start: shift(on(lunar.sankranti), -1), days: 2 },
    { id: "republic-day", start: on("1-26"), days: 1 },
    { id: "holi", start: shift(on(lunar.holi), -1), days: 2 },
    ...lunar.eid.map((d): FestivalSpan => ({ id: "eid", start: on(d), days: 1 })),
    ...lunar.bakrid.map((d): FestivalSpan => ({ id: "bakrid", start: on(d), days: 1 })),
    { id: "navratri", start: shift(dussehra, -9), days: 9 },
    { id: "durga-puja", start: shift(dussehra, -4), days: 5 },
    { id: "dussehra", start: dussehra, days: 1 },
    { id: "karva-chauth", start: on(lunar.karvaChauth), days: 1 },
    { id: "diwali", start: shift(diwali, -2), days: 3 },
    { id: "bhai-dooj", start: on(lunar.bhaiDooj), days: 1 },
    { id: "chhath", start: on(lunar.chhath), days: 2 },
    { id: "gurpurab", start: on(lunar.gurpurab), days: 1 },
    { id: "christmas", start: on("12-24"), days: 2 },
    { id: "new-year", start: on("12-31"), days: 2 },
  ];
  spans.sort((a, b) => dayNumber(a.start) - dayNumber(b.start));
  spanCache.set(year, spans);
  return spans;
}

/** A festival on a given day, and which of its days it is (0 = the first). */
export type FestivalDay = { festival: Festival; dayIndex: number };

/**
 * The festivals on a game date (New Year's Day counts the span that started on 31 December). A
 * one-day festival leads: on Dussehra, the last day of Durga Puja, the day is Dussehra's.
 */
export function festivalsOn(d: GameDay): FestivalDay[] {
  const today = dayNumber(d);
  const out: { day: FestivalDay; days: number }[] = [];
  for (const span of [...festivalCalendar(d.year - 1), ...festivalCalendar(d.year)]) {
    const i = today - dayNumber(span.start);
    if (i >= 0 && i < span.days) out.push({ day: { festival: FESTIVALS[span.id], dayIndex: i }, days: span.days });
  }
  return out.sort((a, b) => Number(a.days > 1) - Number(b.days > 1)).map((f) => f.day);
}

/** What offices do on a game date because of a festival: a holiday beats a half-day; null on an ordinary day. */
export function officeDayOn(d: GameDay): OfficeDay | null {
  let best: OfficeDay | null = null;
  for (const { festival, dayIndex } of festivalsOn(d)) {
    const kind = festival.office[dayIndex];
    if (kind === "holiday") return "holiday";
    if (kind) best = kind;
  }
  return best;
}

/** The biggest festival sale on a game date (0 when there is none). */
export function saleOn(d: GameDay): number {
  return festivalsOn(d).reduce((best, f) => Math.max(best, f.festival.sale), 0);
}

/** The next festival starting after a game date (within the next two years). */
export function nextFestival(d: GameDay): FestivalSpan {
  const today = dayNumber(d);
  const all = [...festivalCalendar(d.year), ...festivalCalendar(d.year + 1)];
  return all.find((s) => dayNumber(s.start) > today) as FestivalSpan;
}

/** Where a festival puts up its big decor (pandals, effigies, ghats), and its greeting is loudest. */
export function isFestivalCentre(festival: Festival, placeKey: string): boolean {
  return festival.centres.includes(placeKey);
}
