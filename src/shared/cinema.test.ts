import { describe, expect, it } from "vitest";
import {
  ALL_SEATS,
  canBook,
  canFinish,
  hallOpen,
  isSeat,
  MOVIES,
  PRICE_CAP,
  PRICE_FLOOR,
  pairOfSeats,
  RUNTIME_MINUTES,
  screenAt,
  seatClass,
  seatsToFill,
  showById,
  showClock,
  showWhen,
  soldSeats,
  ticketPrice,
  ticketToUse,
  upcomingShows,
} from "./cinema";
import { addGameMinutes, gameToReal } from "./clock";
import { gameMinutesBetween } from "./needs";

type At = { year: number; month: number; day: number; hour: number; minute: number };
const addMinutes = (t: At, m: number) => addGameMinutes(gameToReal(t), m);
const at = (day: number, hour: number, minute = 0) => ({ year: 2027, month: 3, day, hour, minute });

describe("cinema shows", () => {
  it("lists the rest of today's shows, then tomorrow's, each about 2.5 game hours", () => {
    const now = addMinutes(at(4, 14), 0);
    const shows = upcomingShows("v3s-mall", now);
    expect(shows.length).toBe(5);
    // 13:15 started 45 minutes ago, too late; 16:30 is next.
    expect(shows[0]?.id).toBe("2027-3-4-2");
    expect(shows.at(-1)?.id).toBe("2027-3-5-1");
    for (const show of shows) {
      expect(Math.round(gameMinutesBetween(show.startsAt, show.endsAt))).toBe(RUNTIME_MINUTES);
      expect(MOVIES).toContain(show.movie);
    }
  });

  it("runs a different film in every slot of a day", () => {
    const films = [0, 1, 2, 3, 4].map((slot) => showById("v3s-mall", `2027-3-4-${slot}`)?.movie.id);
    expect(new Set(films).size).toBe(5);
  });

  it("finds a show by id, the same film every time, and rejects made-up ids", () => {
    const show = showById("v3s-mall", "2027-3-4-3");
    expect(show?.startsAt).toBe(addMinutes(at(4, 19, 45), 0));
    expect(showById("v3s-mall", "2027-3-4-3")?.movie.id).toBe(show?.movie.id);
    expect(showById("v3s-mall", "2027-2-31-0")).toBeUndefined();
    expect(showById("v3s-mall", "2027-3-4-9")).toBeUndefined();
    expect(showById("v3s-mall", "tomorrow")).toBeUndefined();
    expect(show && showClock(show.startsAt)).toBe("19:45");
    expect(show && showClock(show.doorsAt)).toBe("19:15");
  });

  it("books until 20 minutes in, opens the hall half an hour early, and counts it watched at the end", () => {
    const show = showById("v3s-mall", "2027-3-4-2");
    if (!show) throw new Error("no show");
    expect(canBook(show, addMinutes(at(4, 16, 40), 0))).toBe(true);
    expect(canBook(show, addMinutes(at(4, 16, 55), 0))).toBe(false);
    expect(canBook(show, addMinutes(at(3, 10), 0))).toBe(false);
    expect(hallOpen(show, addMinutes(at(4, 16, 5), 0))).toBe(true);
    expect(hallOpen(show, addMinutes(at(4, 15, 50), 0))).toBe(false);
    expect(canFinish(show, addMinutes(at(4, 17), 0))).toBe(false);
    expect(canFinish(show, show.endsAt)).toBe(true);
  });

  it("plays ads, four acts with an interval, then credits", () => {
    const show = showById("v3s-mall", "2027-3-4-2");
    if (!show) throw new Error("no show");
    const kinds = new Set<string>();
    const acts = new Set<number>();
    for (let m = 0; m <= RUNTIME_MINUTES + 15; m += 2) {
      const phase = screenAt(show, addMinutes(at(4, 16, 20), m));
      kinds.add(phase.kind);
      if (phase.kind === "act") acts.add(phase.act);
    }
    expect([...kinds].sort()).toEqual(["act", "ads", "credits", "interval", "waiting"]);
    expect([...acts].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("cinema seats and prices", () => {
  it("has 96 seats in classes, front Classic, back Recliner", () => {
    expect(ALL_SEATS).toHaveLength(96);
    expect(seatClass("A1")).toBe("classic");
    expect(seatClass("E5")).toBe("prime");
    expect(seatClass("H12")).toBe("recliner");
    expect(isSeat("H12")).toBe(true);
    expect(isSeat("I1")).toBe(false);
  });

  it("prices every ticket at ₹200-₹500, dearer for PVR, evenings, weekends and recliners", () => {
    for (const chain of ["PVR", "INOX", "Cinepolis", "Miraj Cinemas"])
      for (const seat of ["A1", "E5", "H1"])
        for (const hour of [10, 13, 16, 19, 22])
          for (const weekday of [2, 6]) {
            const p = ticketPrice(chain, seat, { hour, weekday });
            expect(p).toBeGreaterThanOrEqual(PRICE_FLOOR);
            expect(p).toBeLessThanOrEqual(PRICE_CAP);
            expect(p % 10).toBe(0);
          }
    const tue = { hour: 13, weekday: 2 };
    expect(ticketPrice("PVR", "E5", tue)).toBeGreaterThan(ticketPrice("Miraj Cinemas", "E5", tue));
    expect(ticketPrice("PVR", "E5", { hour: 19, weekday: 2 })).toBeGreaterThan(ticketPrice("PVR", "E5", tue));
    expect(ticketPrice("PVR", "E5", { hour: 13, weekday: 6 })).toBeGreaterThan(ticketPrice("PVR", "E5", tue));
    expect(ticketPrice("PVR", "H1", tue)).toBeGreaterThan(ticketPrice("PVR", "E5", tue));
  });

  it("sells evenings fuller than mornings, and a dying mall emptier, the same seats every time", () => {
    const evening = showById("v3s-mall", "2027-3-4-3");
    const morning = showById("v3s-mall", "2027-3-4-0");
    if (!evening || !morning) throw new Error("no show");
    const full = soldSeats("v3s-mall", evening, "open");
    expect(full.size).toBeGreaterThan(soldSeats("v3s-mall", morning, "open").size);
    expect(soldSeats("v3s-mall", evening, "dying").size).toBeLessThan(full.size);
    expect([...soldSeats("v3s-mall", evening, "open")]).toEqual([...full]);
    expect(full.size).toBeLessThan(ALL_SEATS.length);
  });

  it("titles no film after a real one", () => {
    const ids = new Set(MOVIES.map((m) => m.id));
    expect(ids.size).toBe(MOVIES.length);
    for (const m of MOVIES) expect(m.acts).toHaveLength(4);
  });
});

describe("the usher", () => {
  const view = (id: string, doorsAt: number, startsAt: number, endsAt: number) => ({
    id,
    doorsAt,
    startsAt,
    endsAt,
    audi: 1,
    movie: { id: "m", title: "M", genre: "", rating: "", tagline: "" },
    taken: [],
    prices: { classic: 200, prime: 300, recliner: 400 },
  });
  const shows = [view("a", 100, 130, 280), view("b", 300, 330, 480)];
  const ticket = (showId: string, watched = false) => ({ id: showId, showId, seat: "E1", price: 300, watched });

  it("lets in the ticket whose hall is open, else names the next, never a watched or finished one", () => {
    expect(ticketToUse([ticket("b"), ticket("a")], shows, 120)).toMatchObject({ ticket: { showId: "a" }, open: true });
    expect(ticketToUse([ticket("b")], shows, 120)).toMatchObject({ ticket: { showId: "b" }, open: false });
    expect(ticketToUse([ticket("a", true)], shows, 120)).toBeNull();
    expect(ticketToUse([ticket("a")], shows, 300)).toBeNull();
  });
});

describe("late bookings in the hall", () => {
  it("fills seats sold after the hall was drawn, never the Player's own", () => {
    expect(seatsToFill(new Set(["A1", "B2"]), ["A1", "B2", "C3", "H4"], "H4")).toEqual(["C3"]);
    expect(seatsToFill(new Set(["A1"]), ["A1"], "B2")).toEqual([]);
  });
});

describe("showWhen", () => {
  it("marks a show that starts on the next game day", () => {
    const now = gameToReal({ year: 2025, month: 5, day: 1, hour: 22, minute: 0 });
    expect(showWhen(addGameMinutes(now, 60), now)).toBe("23:00");
    expect(showWhen(addGameMinutes(now, 12 * 60), now)).toBe("Kal 10:00");
  });
});

describe("pairOfSeats", () => {
  it("picks two side-by-side Prime seats, skipping taken ones", () => {
    expect(pairOfSeats(new Set())).toEqual(["E1", "E2"]);
    expect(pairOfSeats(new Set(["E1", "E4"]))).toEqual(["E5", "E6"]);
  });
  it("is null when no pair is left", () => {
    expect(pairOfSeats(new Set(ALL_SEATS.filter((_, i) => i % 2 === 0)))).toBeNull();
  });
});
