import { DRIVING_FEE, LEARNER_FEE, type VehicleKind, vehicleFacts } from "./vehicle";
import { seededRng } from "./world/random";

/**
 * Getting a driving licence the real way: the learner's licence test online (10 road-rule and
 * sign questions, 6 to pass, ₹200), then at least 30 game days on the LL, then a driving test
 * slot at an RTO (₹1,000) with a track: the "8" for two-wheelers, parking for cars. Passing
 * files the licence in the same place the Gaadi app always kept it. Pure.
 */

export { DRIVING_FEE, LEARNER_FEE };
export const LL_WAIT_DAYS = vehicleFacts.licence.waitDays;
export const LL_VALID_DAYS = vehicleFacts.licence.learnerValidDays;

export type Rto = { id: string; name: string; area: string; cityId: string };

/** Where driving tests happen. Generic zonal offices, named for the neighbourhood they are in. */
export const RTOS: readonly Rto[] = [
  { id: "sarai-kale-khan", name: "Zonal RTO, Sarai Kale Khan side", area: "South-East Delhi", cityId: "delhi" },
  { id: "janakpuri", name: "Zonal RTO, Janakpuri side", area: "West Delhi", cityId: "delhi" },
  { id: "noida-33", name: "ARTO Noida, Sector 33 side", area: "Noida", cityId: "noida" },
];

export function rto(id: string): Rto | undefined {
  return RTOS.find((r) => r.id === id);
}

/** Slot start hours (game time) at every RTO: morning, late morning, afternoon. */
export const SLOT_HOURS: readonly number[] = [9, 11, 14];
/** A slot lasts this many game hours: turn up inside it. */
export const SLOT_LENGTH_HOURS = 2;
/** The furthest ahead (game days) a slot can be booked. */
export const BOOK_AHEAD_DAYS = 14;

export type Learner = { kind: VehicleKind; issuedAt: number };
export type Slot = { kind: VehicleKind; rtoId: string; at: number };

export type RtoState = {
  /** Learner's licences held, one per class. */
  learners: Learner[];
  /** The booked driving test, if any (one at a time). */
  slot: Slot | null;
  /** Driving tests sat, ever. */
  attempts: number;
};

export const newRto = (): RtoState => ({ learners: [], slot: null, attempts: 0 });

export function learnerFor(state: RtoState, kind: VehicleKind): Learner | undefined {
  return state.learners.find((l) => l.kind === kind);
}

export type LearnerStatus = "none" | "waiting" | "ready" | "expired";

/**
 * Where an LL stands `days` game days after it was issued: the 30-day wait, then ready for the
 * driving test until it lapses at six months.
 */
export function learnerStatus(learner: Learner | undefined, daysSince: number): LearnerStatus {
  if (!learner) return "none";
  if (daysSince >= LL_VALID_DAYS) return "expired";
  if (daysSince < LL_WAIT_DAYS) return "waiting";
  return "ready";
}

/** Whether a slot is open now: on its day, from its hour for two game hours. */
export function slotOpen(slot: Slot, now: number, hourMs: number): boolean {
  return now >= slot.at && now < slot.at + SLOT_LENGTH_HOURS * hourMs;
}

// ---- The track ----

/** Where the vehicle must be on each beat: left, centre or right of the lane. */
export type Lane = -1 | 0 | 1;

export type Course = {
  kind: VehicleKind;
  title: string;
  hint: string;
  /** The lane wanted at each beat. */
  path: Lane[];
  /** Seconds per beat. */
  beat: number;
  /** What a mistake is called. */
  fault: string;
  /** Faults allowed before the inspector says "agli baar". */
  maxFaults: number;
};

/** The "8": weave around the two poles, left loop then right loop, twice. */
const EIGHT: Lane[] = [0, -1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0];
/** Reverse parking: straight back, full lock, straighten, a touch the other way, straight in. */
const PARKING: Lane[] = [0, 0, 1, 1, 1, 0, -1, -1, 0, 0, 0];

export function course(kind: VehicleKind): Course {
  return kind === "two-wheeler"
    ? {
        kind,
        title: "Track test: the 8",
        hint: "Poles ke beech 8 banao. Pair zameen pe nahi, line pe nahi.",
        path: EIGHT,
        beat: 0.9,
        fault: "Pair zameen pe!",
        maxFaults: 2,
      }
    : {
        kind,
        title: "Track test: reverse parking",
        hint: "Steering ghumao jaise inspector bole. Danda (pole) mat chhoona.",
        path: PARKING,
        beat: 1.1,
        fault: "Pole chhoo gaya!",
        maxFaults: 2,
      };
}

export type TrackState = {
  course: Course;
  /** The beat now being driven. */
  i: number;
  /** Seconds into this beat. */
  t: number;
  /** Where the Player is steering. */
  lane: Lane;
  faults: number;
  /** A gust or a stray dog: the beats where the wanted lane wobbles, seeded. */
  wobble: number[];
};

export function startTrack(kind: VehicleKind, seed: string): TrackState {
  const c = course(kind);
  const rng = seededRng(`track|${seed}`);
  const wobble = c.path.map((_, i) => (i > 0 && i < c.path.length - 1 && rng.chance(0.15) ? 1 : 0));
  return { course: c, i: 0, t: 0, lane: 0, faults: 0, wobble };
}

/** The lane wanted on beat `i`: the course's, unless the inspector's dog walks through. */
export function wanted(s: TrackState, i = s.i): Lane {
  const lane = s.course.path[i] ?? 0;
  if (!s.wobble[i]) return lane;
  return (lane === 0 ? 1 : 0) as Lane;
}

export const trackDone = (s: TrackState) => s.i >= s.course.path.length || s.faults > s.course.maxFaults;

/** The Player steers one step left or right. */
export function steer(s: TrackState, dir: -1 | 1): TrackState {
  if (trackDone(s)) return s;
  const lane = Math.max(-1, Math.min(1, s.lane + dir)) as Lane;
  return { ...s, lane };
}

/** Time passes; at the end of each beat the lane is checked. */
export function tickTrack(s: TrackState, dt: number): TrackState {
  if (trackDone(s)) return s;
  let next = { ...s, t: s.t + dt };
  while (next.t >= next.course.beat && !trackDone(next)) {
    const fault = next.lane !== wanted(next) ? 1 : 0;
    next = { ...next, t: next.t - next.course.beat, i: next.i + 1, faults: next.faults + fault };
  }
  return next;
}

/** Score 0 to 100: twenty off per fault. 60 passes (two faults at most). */
export function trackScore(s: Pick<TrackState, "faults">): number {
  return Math.max(0, 100 - 20 * s.faults);
}

export const TRACK_PASS = 60;
