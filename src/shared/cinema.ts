import { addGameMinutes, daysInMonth, type GameTime, gameToReal, realToGame } from "./clock";
import { seededRng } from "./world/random";

/**
 * A mall's multiplex: the day's shows on the World Clock, a hall of seats, ticket prices at
 * Delhi rates by chain, seat and time of day, and the films (original parodies, never real
 * titles). Pure: the server prices and checks every ticket with this, the client only shows it.
 */

/** Show starts on the World Clock, every day: morning, matinee, evening and the late show. */
export const SHOW_SLOTS: readonly { hour: number; minute: number }[] = [
  { hour: 10, minute: 0 },
  { hour: 13, minute: 15 },
  { hour: 16, minute: 30 },
  { hour: 19, minute: 45 },
  { hour: 22, minute: 45 },
];

/** A film with ads, trailers and the interval: about two and a half World Clock hours. */
export const RUNTIME_MINUTES = 150;
/** Walk in up to this long after the start (the ads cover for you). */
export const LATE_ENTRY_MINUTES = 20;
/** The hall opens for a show this long before it starts. */
export const DOORS_OPEN_MINUTES = 30;
/** A show is bookable this far ahead. */
export const BOOK_AHEAD_MINUTES = 24 * 60;
/** Sitting through a whole film: a little rested and in a better mood. */
export const WATCH_EFFECT = { bhookh: 0, energy: 12 } as const;

/** Rows front to back, seats per row. */
export const SEAT_ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const SEATS_PER_ROW = 12;
/** The aisle falls after this seat number in every row. */
export const AISLE_AFTER = 6;

export type SeatClass = "classic" | "prime" | "recliner";
export const SEAT_CLASS_NAME: Record<SeatClass, string> = {
  classic: "Classic (neck pain free)",
  prime: "Prime",
  recliner: "Recliner",
};

/** The front three rows are Classic, the back row is recliners, the rest Prime. */
export function seatClass(seat: string): SeatClass {
  const row = seat.charAt(0);
  if (row === "H") return "recliner";
  return row === "A" || row === "B" || row === "C" ? "classic" : "prime";
}

/** Every seat in the hall, row by row: "A1".."H12". */
export const ALL_SEATS: readonly string[] = SEAT_ROWS.flatMap((row) =>
  Array.from({ length: SEATS_PER_ROW }, (_, k) => `${row}${k + 1}`),
);

/** Two side-by-side free seats for a date, Prime rows first; null if none are left together. */
export function pairOfSeats(taken: ReadonlySet<string>): [string, string] | null {
  for (const row of ["E", "D", "F", "G", "C", "B", "A", "H"]) {
    for (let n = 1; n < SEATS_PER_ROW; n += 2) {
      const a = `${row}${n}`;
      const b = `${row}${n + 1}`;
      if (!taken.has(a) && !taken.has(b)) return [a, b];
    }
  }
  return null;
}

export function isSeat(seat: string): boolean {
  return ALL_SEATS.includes(seat);
}

/** What a chain charges for a Prime seat at a matinee, before time of day and the weekend. */
const CHAIN_BASE: Record<string, number> = { PVR: 300, INOX: 290, Cinepolis: 270 };
/** Single-brand and smaller chains (Miraj, Wave, MovieMax...) are cheaper. */
const OTHER_BASE = 220;
const CLASS_DELTA: Record<SeatClass, number> = { classic: -60, prime: 0, recliner: 170 };
export const PRICE_FLOOR = 200;
export const PRICE_CAP = 500;

export type DayPart = "morning" | "matinee" | "evening" | "late";

export function dayPartOf(hour: number): DayPart {
  if (hour < 12) return "morning";
  if (hour < 17) return "matinee";
  if (hour < 21) return "evening";
  return "late";
}

const DAY_PART_FACTOR: Record<DayPart, number> = { morning: 0.8, matinee: 1, evening: 1.2, late: 1.05 };

/** A ticket in whole rupees, rounded to ₹10, always ₹200 to ₹500. */
export function ticketPrice(chain: string, seat: string, start: Pick<GameTime, "hour" | "weekday">): number {
  const base = (CHAIN_BASE[chain] ?? OTHER_BASE) + CLASS_DELTA[seatClass(seat)];
  const weekend = start.weekday === 0 || start.weekday === 6 ? 1.1 : 1;
  const raw = base * DAY_PART_FACTOR[dayPartOf(start.hour)] * weekend;
  return Math.max(PRICE_FLOOR, Math.min(PRICE_CAP, Math.round(raw / 10) * 10));
}

/** An original film. `acts` are what the screen shows, in order. */
export type Movie = { id: string; title: string; genre: string; rating: string; tagline: string; acts: string[] };

export const MOVIES: readonly Movie[] = [
  {
    id: "dilli-dhamaka-3",
    title: "Dilli Dhamaka 3",
    genre: "Action",
    rating: "UA 13+",
    tagline: "Is baar flyover bhi udega.",
    acts: [
      "Hero slow motion mein Ring Road pe chalta hai. Traffic bhi slow motion mein hai.",
      "Villain ne DTC bus hijack kar li. Bus phir bhi time pe nahi aayi.",
      "Interval: hero ne 40 goons ko maara. Ek bhi challan nahi kata.",
      "Climax ITO pe. Jam itna lamba ki villain khud surrender kar deta hai.",
    ],
  },
  {
    id: "appraisal-cycle",
    title: "Appraisal Cycle",
    genre: "Tragedy",
    rating: "A for Anxiety",
    tagline: "Rating: meets expectations. Hike: does not.",
    acts: [
      "Ek employee saal bhar weekend pe kaam karta hai.",
      "Manager: 'Great year! Budget thoda tight hai.'",
      "Interval: HR ne 'feedback form' bheja. Hall mein sab ro rahe hain.",
      "Climax: 3% hike. Background mein sad violin. Credits mein bhi.",
    ],
  },
  {
    id: "rajiv-chowk-romance",
    title: "Rajiv Chowk Romance",
    genre: "Romance",
    rating: "U",
    tagline: "Platform 1 pe mile, Platform 2 pe bichhde.",
    acts: [
      "Woh Blue Line pe, woh Yellow Line pe. Nazrein interchange pe milti hain.",
      "Gaana: 'Doors will open on the left'. Choreography escalator pe.",
      "Interval: Ladies coach ka galat side. Drama.",
      "Climax: dono ek hi metro card share karte hain. Balance: ₹12.",
    ],
  },
  {
    id: "ghost-mall",
    title: "Ghost Mall",
    genre: "Horror",
    rating: "A",
    tagline: "Based on a true story. Shayad isi mall ki.",
    acts: [
      "Teen dost raat ko khaali mall mein ghuste hain. Escalator khud chalne lagta hai.",
      "Food court mein ek chhaya: 'Ek momo plate de do...'",
      "Interval: hall ki lights band. Asli mein. Popcorn gir gaya.",
      "Climax: bhoot ek dukaan kiraye pe leta hai. Mall phir se 'open' hai.",
    ],
  },
  {
    id: "notice-period",
    title: "Notice Period",
    genre: "Thriller",
    rating: "UA 16+",
    tagline: "90 din. Ek laptop. Koi handover nahi.",
    acts: [
      "Resignation bhej diya. Manager ne 'seen' kiya, reply nahi.",
      "Exit interview mein suspense music.",
      "Interval: counter offer aaya. Hall mein saans ruk gayi.",
      "Climax: last day pe laptop return. IT wale ne charger maanga. Charger gayab.",
    ],
  },
  {
    id: "sharma-ji-returns",
    title: "Sharma Ji Ka Beta Returns",
    genre: "Family Drama",
    rating: "U",
    tagline: "Woh phir se topper hai. Aap phir se nahi.",
    acts: [
      "Sharma ji ka beta US se lauta. Poora mohalla airport pe.",
      "Rishtedaar compare karte hain. Aapki salary slide pe dikhayi jaati hai.",
      "Interval: mummy ka WhatsApp forward. 'Beta dekho, kitna seedha hai.'",
      "Climax: pata chala woh bhi EMI pe hai. Sab gale milte hain.",
    ],
  },
  {
    id: "monsoon-over-munirka",
    title: "Monsoon Over Munirka",
    genre: "Musical",
    rating: "U",
    tagline: "Baarish, chai aur ek drain jo kabhi saaf nahi hua.",
    acts: [
      "Pehli baarish. Sab gaana gaate hain. Gaddhe bhi.",
      "Ek chhatri, do log, teen auto wale jo mana kar dete hain.",
      "Interval: underpass bhar gaya. Gaana boat pe continue hota hai.",
      "Climax: dhoop nikli. Humidity 98%. Credits mein pasina.",
    ],
  },
  {
    id: "auto-wallahs",
    title: "Attack of the Auto-Wallahs",
    genre: "Comedy",
    rating: "UA 7+",
    tagline: "Meter? Kaunsa meter?",
    acts: [
      "Ek sawari, das auto. Koi Noida nahi jaayega.",
      "Haggling scene: 22 minute ka single take.",
      "Interval: CNG khatam. Sab dhakka lagate hain.",
      "Climax: hero meter se jaata hai. Audience standing ovation deti hai.",
    ],
  },
];

export function movieById(id: string): Movie | undefined {
  return MOVIES.find((m) => m.id === id);
}

/** One show: `id` is "<year>-<month>-<day>-<slot>" on the World Clock; times are real ms. */
export type Show = {
  id: string;
  slot: number;
  /** When the hall opens, half an hour before the start. */
  doorsAt: number;
  startsAt: number;
  endsAt: number;
  movie: Movie;
  audi: number;
};

type Day = Pick<GameTime, "year" | "month" | "day">;

function showOn(mallId: string, day: Day, slot: number): Show {
  const at = SHOW_SLOTS[slot] as { hour: number; minute: number };
  const startsAt = gameToReal({ ...day, ...at });
  const doors = at.hour * 60 + at.minute - DOORS_OPEN_MINUTES;
  const doorsAt = gameToReal({ ...day, hour: Math.floor(doors / 60), minute: doors % 60 });
  const rng = seededRng(`show:${mallId}:${day.year}-${day.month}-${day.day}:${slot}`);
  return {
    id: `${day.year}-${day.month}-${day.day}-${slot}`,
    slot,
    doorsAt,
    startsAt,
    endsAt: addGameMinutes(startsAt, RUNTIME_MINUTES),
    // A different film in every slot of a day: the day picks where the list starts.
    movie: MOVIES[
      (seededRng(`films:${mallId}:${day.year}-${day.month}-${day.day}`).int(0, MOVIES.length - 1) + slot * 3) %
        MOVIES.length
    ] as Movie,
    audi: rng.int(1, 6),
  };
}

const SHOW_ID = /^(\d{4})-(\d{1,2})-(\d{1,2})-(\d)$/;

/** A show by its id at a mall, or undefined if the id is not a real show. */
export function showById(mallId: string, id: string): Show | undefined {
  const m = SHOW_ID.exec(id);
  if (!m) return undefined;
  const [year, month, day, slot] = m.slice(1).map(Number) as [number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || slot >= SHOW_SLOTS.length) {
    return undefined;
  }
  try {
    return showOn(mallId, { year, month, day }, slot);
  } catch {
    return undefined;
  }
}

/** Shows still bookable at `now`, soonest first: the rest of today, then tomorrow. */
export function upcomingShows(mallId: string, now: number, limit = 5): Show[] {
  const out: Show[] = [];
  for (let d = 0; d < 2 && out.length < limit; d++) {
    const t = realToGame(addGameMinutes(now, d * 24 * 60));
    for (let s = 0; s < SHOW_SLOTS.length && out.length < limit; s++) {
      const show = showOn(mallId, t, s);
      if (canBook(show, now)) out.push(show);
    }
  }
  return out;
}

/** Bookable until a little after it starts, and no more than a day ahead. */
export function canBook(show: Show, now: number): boolean {
  return (
    now < addGameMinutes(show.startsAt, LATE_ENTRY_MINUTES) && show.startsAt <= addGameMinutes(now, BOOK_AHEAD_MINUTES)
  );
}

/** How often an open box office or a hall still selling asks again which seats are sold (real ms). */
export const SEAT_POLL_MS = 4_000;

/** Seats sold since the hall was drawn (the Player's own left out), to fill with people. */
export function seatsToFill(shown: ReadonlySet<string>, taken: readonly string[], mine: string): string[] {
  return taken.filter((seat) => seat !== mine && !shown.has(seat));
}

/** The usher lets ticket holders in from half an hour before the start until the end. */
export function hallOpen(show: Show, now: number): boolean {
  return now >= show.doorsAt && now < show.endsAt;
}

/** The film counts as watched once the Player sat to the end (the last few minutes are credits). */
export function canFinish(show: Show, now: number): boolean {
  return now >= addGameMinutes(show.startsAt, RUNTIME_MINUTES - 10) && now < addGameMinutes(show.endsAt, 6 * 60);
}

export type ScreenPhase =
  | { kind: "waiting"; text: string }
  | { kind: "ads"; text: string }
  | { kind: "act"; act: number; text: string }
  | { kind: "interval"; text: string }
  | { kind: "credits"; text: string };

const ADS = [
  "Ad: 'Dhoom Deo'. Ek spray, aur poora office behosh.",
  "Ad: Pan masala, par 'elaichi' wala. Sab jaante hain.",
  "Trailer: 'Dilli Dhamaka 4'. Coming soon. Phir se flyover.",
  "Mukesh ki kahani: smoking kills. Hall mein sab chup.",
  "Rashtragaan. Sab khade ho jaate hain.",
];

/**
 * What is on the screen at `now`: the ads and trailers before the start, the film in four
 * acts with the interval in the middle, then the credits.
 */
export function screenAt(show: Show, now: number): ScreenPhase {
  if (now < show.startsAt)
    return { kind: "waiting", text: "Screen pe 'Please switch off your phones'. Koi nahi karta." };
  const elapsed = (now - show.startsAt) / (show.endsAt - show.startsAt);
  if (elapsed >= 1)
    return { kind: "credits", text: `${show.movie.title} — The End. Credits mein 400 log, aap uthke chal dete ho.` };
  if (elapsed < 0.1)
    return { kind: "ads", text: ADS[Math.min(ADS.length - 1, Math.floor((elapsed / 0.1) * ADS.length))] as string };
  if (elapsed >= 0.5 && elapsed < 0.56)
    return { kind: "interval", text: "INTERVAL. Samosa ₹250. Washroom ki line 40 log." };
  const film = elapsed < 0.5 ? (elapsed - 0.1) / 0.4 / 2 : 0.5 + (elapsed - 0.56) / 0.44 / 2;
  const act = Math.min(show.movie.acts.length - 1, Math.floor(film * show.movie.acts.length));
  if (elapsed > 0.95)
    return { kind: "credits", text: `${show.movie.title}. Ek Dihaadi Films production. Koi asli film nahi.` };
  return { kind: "act", act, text: show.movie.acts[act] as string };
}

/** How full a show is before anyone in the game books: busy evenings, empty mornings, fewer in a dying mall. */
const FULLNESS: Record<DayPart, number> = { morning: 0.15, matinee: 0.35, evening: 0.65, late: 0.4 };

/** Seats already sold to the people of Delhi (not Players), the same every time for a show. */
export function soldSeats(mallId: string, show: Show, status: "open" | "dying" | "dead"): Set<string> {
  const t = realToGame(show.startsAt);
  const fullness = FULLNESS[dayPartOf(t.hour)] * (status === "open" ? 1 : 0.35) * (t.weekday % 6 === 0 ? 1.25 : 1);
  const rng = seededRng(`seats:${mallId}:${show.id}`);
  const count = Math.min(ALL_SEATS.length - 8, Math.round(ALL_SEATS.length * fullness));
  // Couples book in twos, so sold seats come in pairs where they can.
  const sold = new Set<string>();
  for (const seat of rng.shuffle(ALL_SEATS)) {
    if (sold.size >= count) break;
    sold.add(seat);
    const n = Number(seat.slice(1));
    if (sold.size < count && n % 2 === 1 && n < SEATS_PER_ROW) sold.add(`${seat.charAt(0)}${n + 1}`);
  }
  return sold;
}

/** A show as the API returns it: times, the film, seats gone and what each class costs. */
export type ShowView = {
  id: string;
  doorsAt: number;
  startsAt: number;
  endsAt: number;
  audi: number;
  movie: { id: string; title: string; genre: string; rating: string; tagline: string };
  taken: string[];
  prices: { classic: number; prime: number; recliner: number };
};

export type TicketView = { id: string; showId: string; seat: string; price: number; watched: boolean };

/** A show's time on the box office board, with "kal" when it starts on the next game day. */
export function showWhen(startsAt: number, now: number): string {
  const a = realToGame(startsAt);
  const b = realToGame(now);
  const sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
  return sameDay ? showClock(startsAt) : `Kal ${showClock(startsAt)}`;
}

/** A World Clock time for a ticket or a board: "19:45". */
export function showClock(realMs: number): string {
  const t = realToGame(realMs);
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

/**
 * Of the Player's tickets, the one the usher lets in now (its hall open), or else the next one
 * still to come (to say when its doors open). Watched tickets and finished shows are ignored.
 */
export function ticketToUse(
  tickets: readonly TicketView[],
  shows: readonly ShowView[],
  now: number,
): { ticket: TicketView; show: ShowView; open: boolean } | null {
  const held = tickets
    .filter((t) => !t.watched)
    .flatMap((ticket) => {
      const show = shows.find((s) => s.id === ticket.showId);
      return show && show.endsAt > now ? [{ ticket, show }] : [];
    })
    .sort((a, b) => a.show.startsAt - b.show.startsAt);
  const inside = held.find((x) => now >= x.show.doorsAt);
  if (inside) return { ...inside, open: true };
  const next = held[0];
  return next ? { ...next, open: false } : null;
}
