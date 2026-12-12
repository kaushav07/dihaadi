import { weekdayOf } from "../clock";
import { seededRng } from "../world/random";

/**
 * The Indian Pitch League: a T20 season every year from late March to the end of May, with ten
 * city teams (original names, no real franchise marks). The schedule, the results and the table
 * are pure functions of the game year, so every Player sees the same season. Matches start at
 * 7:30 pm game time; the Delhi side plays its home games at the Dilli Gate Stadium (a Kotla-style
 * ground near Delhi Gate), where tickets cost what real ones do.
 */

export type TeamId = "DD" | "MM" | "CC" | "BB" | "KK" | "JJ" | "PP" | "HH" | "LN" | "AA";

export type Team = { id: TeamId; name: string; city: string; ground: string; colour: string };

export const LEAGUE_NAME = "Indian Pitch League";

export const TEAMS: readonly Team[] = [
  { id: "DD", name: "Dilli Dhurandhars", city: "Delhi", ground: "Dilli Gate Stadium", colour: "#1d4fd8" },
  { id: "MM", name: "Mumbai Monsoons", city: "Mumbai", ground: "Marine Lines Maidan", colour: "#0b7fab" },
  { id: "CC", name: "Chennai Cyclones", city: "Chennai", ground: "Marina Oval", colour: "#e6b800" },
  { id: "BB", name: "Bengaluru Bytes", city: "Bengaluru", ground: "Cubbon Park Ground", colour: "#c8102e" },
  { id: "KK", name: "Kolkata Kalakaars", city: "Kolkata", ground: "Hooghly Gardens", colour: "#5b2c8f" },
  { id: "JJ", name: "Jaipur Jaguars", city: "Jaipur", ground: "Pink City Stadium", colour: "#e5498f" },
  { id: "PP", name: "Punjab Pehelwans", city: "Mohali", ground: "Sector 63 Stadium", colour: "#d9381e" },
  { id: "HH", name: "Hyderabad Hawks", city: "Hyderabad", ground: "Charminar Park", colour: "#f26b1d" },
  { id: "LN", name: "Lucknow Nawabs", city: "Lucknow", ground: "Gomti Nagar Stadium", colour: "#2a9d8f" },
  { id: "AA", name: "Ahmedabad Arrows", city: "Ahmedabad", ground: "Sabarmati Stadium", colour: "#1b2a4a" },
];

/** The Delhi side, whose home games the Player can get tickets for. */
export const HOME_TEAM: TeamId = "DD";

export function team(id: TeamId): Team {
  return TEAMS.find((t) => t.id === id) as Team;
}

export type Stage = "league" | "qualifier-1" | "eliminator" | "qualifier-2" | "final";

export type Fixture = {
  /** "2027-07": the year and the match number. */
  id: string;
  no: number;
  stage: Stage;
  year: number;
  month: number;
  day: number;
  /** For playoffs, the teams are known only once the league is over (see {@link iplSeason}). */
  home: TeamId;
  away: TeamId;
  ground: string;
};

export type Result = { winner: TeamId; loser: TeamId; line: string };
export type Played = Fixture & { result: Result };

/** Game hours a match is on: from 7:30 pm (the hour of 19) to about 11 pm. */
export const MATCH_HOURS: readonly [number, number] = [19, 23];
/** The season opens on this day (late March) and plays on every day but Mondays and Thursdays. */
export const SEASON_START = { month: 3, day: 22 } as const;
const REST_DAYS = new Set([1, 4]);

/** The match days of a season, in order, from the opening day: enough for `count` matches. */
function matchDays(year: number, count: number): { year: number; month: number; day: number }[] {
  const out: { year: number; month: number; day: number }[] = [];
  const d = new Date(Date.UTC(year, SEASON_START.month - 1, SEASON_START.day));
  while (out.length < count) {
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    if (!REST_DAYS.has(weekdayOf(y, m, day))) out.push({ year: y, month: m, day });
    d.setUTCDate(day + 1);
  }
  return out;
}

/** The 45 league fixtures: every team plays every other once (the circle method), in a seeded order. */
function leagueFixtures(year: number): [TeamId, TeamId][] {
  const rng = seededRng(`ipl-fixtures|${year}`);
  const ids = rng.shuffle(TEAMS.map((t) => t.id));
  const rounds: [TeamId, TeamId][][] = [];
  const ring = [...ids];
  for (let r = 0; r < ids.length - 1; r++) {
    const round: [TeamId, TeamId][] = [];
    for (let i = 0; i < ids.length / 2; i++) {
      const a = ring[i] as TeamId;
      const b = ring[ring.length - 1 - i] as TeamId;
      round.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(rng.shuffle(round));
    // Keep the first team fixed and turn the rest one step.
    ring.splice(1, 0, ring.pop() as TeamId);
  }
  return rounds.flat();
}

/** Who wins: a seeded toss of the match, with a little home advantage. */
export function decide(year: number, no: number, home: TeamId, away: TeamId): Result {
  const rng = seededRng(`ipl-result|${year}|${no}`);
  const homeWins = rng.chance(0.55);
  const winner = homeWins ? home : away;
  const loser = homeWins ? away : home;
  const chased = rng.chance(0.5);
  const line = chased
    ? `${team(winner).name} won by ${rng.int(2, 8)} wickets`
    : `${team(winner).name} won by ${rng.int(4, 45)} runs`;
  return { winner, loser, line };
}

export type TableRow = { team: TeamId; played: number; won: number; points: number };

/** The league table from played league matches: two points a win, ties split by a seeded NRR. */
export function table(year: number, played: readonly Played[]): TableRow[] {
  const rows = new Map<TeamId, TableRow>(TEAMS.map((t) => [t.id, { team: t.id, played: 0, won: 0, points: 0 }]));
  for (const m of played) {
    if (m.stage !== "league") continue;
    for (const id of [m.home, m.away]) (rows.get(id) as TableRow).played++;
    const w = rows.get(m.result.winner) as TableRow;
    w.won++;
    w.points += 2;
  }
  const nrr = seededRng(`ipl-nrr|${year}`);
  const tie = new Map(TEAMS.map((t) => [t.id, nrr.next()]));
  return [...rows.values()].sort((a, b) => b.points - a.points || (tie.get(b.team) ?? 0) - (tie.get(a.team) ?? 0));
}

const seasons = new Map<number, Played[]>();

/** The whole season, every match with its result, playoffs filled in from the league table. */
export function iplSeason(year: number): Played[] {
  const cached = seasons.get(year);
  if (cached) return cached;
  const pairs = leagueFixtures(year);
  const days = matchDays(year, pairs.length + 4);
  const played: Played[] = [];
  const add = (stage: Stage, home: TeamId, away: TeamId) => {
    const no = played.length + 1;
    const d = days[no - 1] as (typeof days)[number];
    const fixture: Fixture = {
      id: `${year}-${String(no).padStart(2, "0")}`,
      no,
      stage,
      ...d,
      home,
      away,
      ground: team(home).ground,
    };
    const result = decide(year, no, home, away);
    played.push({ ...fixture, result });
    return result;
  };
  for (const [home, away] of pairs) add("league", home, away);
  const [first, second, third, fourth] = table(year, played).map((r) => r.team) as TeamId[];
  const q1 = add("qualifier-1", first as TeamId, second as TeamId);
  const el = add("eliminator", third as TeamId, fourth as TeamId);
  const q2 = add("qualifier-2", q1.loser, el.winner);
  add("final", q1.winner, q2.winner);
  seasons.set(year, played);
  return played;
}

/** The match on a game day, if any. */
export function matchOn(d: { year: number; month: number; day: number }): Played | null {
  if (d.month < 3 || d.month > 6) return null;
  return iplSeason(d.year).find((m) => m.month === d.month && m.day === d.day) ?? null;
}

/** The match being played right now (match day, between 7:30 pm and 11 pm), if any. */
export function liveMatch(t: { year: number; month: number; day: number; hour: number }): Played | null {
  if (t.hour < MATCH_HOURS[0] || t.hour >= MATCH_HOURS[1]) return null;
  return matchOn(t);
}

export function matchById(id: string): Played | null {
  const year = Number(id.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  return iplSeason(year).find((m) => m.id === id) ?? null;
}

/** Whether a game date is on or after a match's day (a match "is over" once its day has passed or it has been played). */
export function dayOrder(d: { year: number; month: number; day: number }): number {
  return d.year * 10_000 + d.month * 100 + d.day;
}

/** The next matches from a game date (today's included), at most `n`. */
export function upcoming(d: { year: number; month: number; day: number }, n: number): Played[] {
  const today = dayOrder(d);
  const out: Played[] = [];
  for (const year of [d.year, d.year + 1]) {
    for (const m of iplSeason(year)) {
      if (dayOrder(m) < today) continue;
      out.push(m);
      if (out.length >= n) return out;
    }
  }
  return out;
}

/** The stands at the Dilli Gate Stadium and what a seat costs (2025-26 prices). */
export const STANDS = [
  { id: "east-general", name: "East Stand, General", price: 1_000 },
  { id: "west-lower", name: "West Stand, Lower Tier", price: 1_750 },
  { id: "north-upper", name: "North Stand, Upper Tier", price: 2_500 },
  { id: "pavilion", name: "Pavilion Club House", price: 5_000 },
] as const;
export type StandId = (typeof STANDS)[number]["id"];

export function stand(id: string) {
  return STANDS.find((s) => s.id === id);
}

/** Whether a fixture is at the Dilli Gate Stadium, so the Player can go. */
export const atDelhi = (m: Fixture) => m.home === HOME_TEAM;

/** Watching on the dhaba's TV with the crowd: a small lift, more when Dilli plays and wins. */
export function watchLift(m: Played): number {
  const dilli = m.home === HOME_TEAM || m.away === HOME_TEAM;
  return dilli && m.result.winner === HOME_TEAM ? 6 : 4;
}

/** Being there: a big lift, bigger when Dilli wins at home. */
export function stadiumLift(m: Played): number {
  return m.result.winner === HOME_TEAM ? 15 : 10;
}

/** The match-day scene at the stadium, seeded by the match: a few lines, in order. */
export function matchDayScene(m: Played): string[] {
  const rng = seededRng(`ipl-scene|${m.id}`);
  const away = team(m.home === HOME_TEAM ? m.away : m.home);
  return [
    "Violet Line pe sab neeli jersey mein. Delhi Gate station se bheed ke saath paidal.",
    rng.pick([
      "Gate pe frisking: sikka nahi, power bank nahi, bas josh allowed.",
      "Gate pe line: 40 minute. Peeche wale uncle ne poori team selection samjha di.",
    ]),
    rng.pick([
      "Andar chhole-kulche ₹150 ke, paani ₹50 ka. Phir bhi khaaya, match hai.",
      "Stand mein ek aunty ghar ke paranthe baant rahi hain. Dilli ka dil.",
    ]),
    `Toss hua. Dilli Dhurandhars vs ${away.name}. Poora stadium: "Dil-li! Dil-li!"`,
    rng.pick([
      "Mexican wave teen baar ghoom gayi. Pavilion walon ne bhi haath uthaya.",
      "DJ ne dhol wale beats bajaye, poora stand bhangra karne laga.",
      "Ek chakka seedha East Stand mein. Ball pakadne wala ab celebrity hai.",
    ]),
    `${m.result.line}.`,
    m.result.winner === HOME_TEAM
      ? "Bahar nikle toh dhol baj rahe the. Ghar tak gala baitha hua."
      : "Haar gaye, par kya mahaul tha. Agle match ka ticket? Dekhte hain.",
  ];
}
