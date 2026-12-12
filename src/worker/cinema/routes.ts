import { Hono } from "hono";
import { z } from "zod";
import {
  ALL_SEATS,
  canBook,
  canFinish,
  hallOpen,
  isSeat,
  type Show,
  type ShowView,
  showById,
  soldSeats,
  type TicketView,
  ticketPrice,
  upcomingShows,
  WATCH_EFFECT,
} from "../../shared/cinema";
import { realToGame } from "../../shared/clock";
import { moodEnergyFactor } from "../../shared/economy/mood";
import { eat, energyPausedFrom, needsAt } from "../../shared/needs";
import type { Mall } from "../../shared/schema/world";
import type { Place } from "../../shared/travel";
import { malls, zonesAt } from "../../shared/world/zones";
import type { SessionDeps } from "../auth/require-player";
import { requirePlayer } from "../auth/require-player";
import type { CinemaTicketRow } from "../db/schema";
import { cardRefused, PayVia, paymentFor } from "../economy/payment";
import { economyStore } from "../economy/store";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { needsNow } from "../shop/needs-now";
import { shopStore } from "../shop/store";
import { cinemaStore } from "./store";

const TicketBody = z.object({
  mallId: z.string().min(1).max(64),
  showId: z.string().min(1).max(20),
  seat: z.string().min(2).max(3),
  /** UPI from the bank (default), or the Udhaar card. */
  pay: PayVia,
});

const WatchBody = z.object({ ticketId: z.string().min(1).max(64) });

/** The mall with a working multiplex, or undefined (no such mall, no cinema, or a dead mall). */
function cinemaMall(id: string): (Mall & { multiplex: string }) | undefined {
  const mall = malls.find((m) => m.id === id);
  return mall?.multiplex && mall.status !== "dead" ? (mall as Mall & { multiplex: string }) : undefined;
}

function prices(chain: string, show: Show): ShowView["prices"] {
  const t = realToGame(show.startsAt);
  return {
    classic: ticketPrice(chain, "A1", t),
    prime: ticketPrice(chain, "E1", t),
    recliner: ticketPrice(chain, "H1", t),
  };
}

function ticketView(row: CinemaTicketRow): TicketView {
  return { id: row.id, showId: row.showId, seat: row.seat, price: row.price, watched: row.watchedAt !== null };
}

/** The street a Place opens onto: Home is the Player's own Area. */
function streetOf(place: Place, areaId: string) {
  return place.kind === "home" ? { kind: "area" as const, id: areaId } : place;
}

/**
 * A mall multiplex. `GET /cinema/:mallId` is the next shows with seats and prices and the
 * Player's tickets there; `POST /cinema/ticket` buys one seat (the Player must be at the mall,
 * the seat free, the price from shared/cinema.ts); `POST /cinema/watch` is sitting through to
 * the end, once per ticket, for the film's lift.
 */
export function cinemaRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  app.get("/:mallId", async (c) => {
    const mall = cinemaMall(c.req.param("mallId"));
    if (!mall) return c.json({ error: "no_cinema" }, 404);
    const playerId = c.get("playerId");
    const store = cinemaStore(deps.db(c.env));
    const now = deps.now();
    const shows = upcomingShows(mall.id, now);
    const mine = await store.mine(playerId, mall.id);
    const extra = mine
      .map((t) => showById(mall.id, t.showId))
      .filter((s): s is Show => s !== undefined && !shows.some((x) => x.id === s.id) && s.endsAt > now);
    const all = [...extra, ...shows];
    const taken = await store.taken(
      mall.id,
      all.map((s) => s.id),
    );
    const view: ShowView[] = all.map((show) => {
      const sold = soldSeats(mall.id, show, mall.status);
      for (const t of taken) if (t.showId === show.id) sold.add(t.seat);
      return {
        id: show.id,
        doorsAt: show.doorsAt,
        startsAt: show.startsAt,
        endsAt: show.endsAt,
        audi: show.audi,
        movie: {
          id: show.movie.id,
          title: show.movie.title,
          genre: show.movie.genre,
          rating: show.movie.rating,
          tagline: show.movie.tagline,
        },
        taken: ALL_SEATS.filter((s) => sold.has(s)),
        prices: prices(mall.multiplex, show),
      };
    });
    return c.json({
      mall: { id: mall.id, name: mall.name, chain: mall.multiplex, status: mall.status },
      shows: view,
      tickets: mine.map(ticketView),
      now,
    });
  });

  app.post("/ticket", async (c) => {
    const body = TicketBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const { mallId, showId, seat } = body.data;
    const mall = cinemaMall(mallId);
    if (!mall) return c.json({ error: "no_cinema" }, 404);
    const show = showById(mall.id, showId);
    if (!show) return c.json({ error: "no_such_show" }, 404);
    if (!isSeat(seat)) return c.json({ error: "no_such_seat" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    const now = deps.now();
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return c.json({ error: "in_transit" }, 409);
    const street = streetOf(here.place, life.areaId);
    if (!zonesAt(street).some((z) => z.kind === "mall" && z.id === mall.id)) return c.json({ error: "not_here" }, 404);
    if (!canBook(show, now)) return c.json({ error: "show_closed" }, 409);
    if (soldSeats(mall.id, show, mall.status).has(seat)) return c.json({ error: "seat_taken" }, 409);
    const price = ticketPrice(mall.multiplex, seat, realToGame(show.startsAt));
    const via = body.data.pay;
    if (via === "upi" && life.bankBalance < price) return c.json({ error: "insufficient_funds", price }, 402);
    const pay = await paymentFor(db, playerId, via, price, `${mall.multiplex} ${show.movie.title}, seat ${seat}`, now);
    if ("error" in pay) return cardRefused(pay.error);
    const id = deps.newId();
    const result = await cinemaStore(db).buy(
      playerId,
      { id, mallId: mall.id, showId, seat, price, boughtAt: now },
      pay,
    );
    if (result === "taken") return c.json({ error: "seat_taken" }, 409);
    if (result === null) {
      return via === "card" ? c.json({ error: "try_again" }, 409) : c.json({ error: "insufficient_funds", price }, 402);
    }
    return c.json(
      {
        ticket: { id, showId, seat, price, watched: false } satisfies TicketView,
        bankBalance: result,
        paidBy: via,
        hallOpen: hallOpen(show, now),
        now,
      },
      201,
    );
  });

  app.post("/watch", async (c) => {
    const body = WatchBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const playerId = c.get("playerId");
    const db = deps.db(c.env);
    const store = cinemaStore(db);
    const ticket = await store.ticket(playerId, body.data.ticketId);
    if (!ticket) return c.json({ error: "no_ticket" }, 404);
    if (ticket.watchedAt) return c.json({ error: "already_watched" }, 409);
    const show = showById(ticket.mallId, ticket.showId);
    if (!show) return c.json({ error: "no_such_show" }, 404);
    const now = deps.now();
    if (!canFinish(show, now)) return c.json({ error: now < show.endsAt ? "still_running" : "too_late" }, 409);
    // A film is a rest: Energy does not run down in the seat (from the show's start), then the lift.
    const current = await needsNow(db, playerId, now);
    const [stored, mood] = await Promise.all([shopStore(db).needsSeen(playerId), economyStore(db).mood(playerId, now)]);
    const rested = energyPausedFrom(stored?.record ?? null, show.startsAt, moodEnergyFactor(mood));
    const needs = eat({ ...current, energy: Math.max(current.energy, rested) }, WATCH_EFFECT);
    if (!(await store.watch(playerId, ticket.id, needs, now))) return c.json({ error: "already_watched" }, 409);
    return c.json({ needs, movie: show.movie.title, now });
  });

  return app;
}
