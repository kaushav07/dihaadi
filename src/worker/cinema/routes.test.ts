import { beforeEach, describe, expect, it } from "vitest";
import {
  ALL_SEATS,
  PRICE_CAP,
  PRICE_FLOOR,
  type ShowView,
  showById,
  soldSeats,
  type TicketView,
} from "../../shared/cinema";
import { addGameMinutes, gameToReal } from "../../shared/clock";
import { createApp } from "../app";
import { SESSION_COOKIE } from "../auth/session";
import type { Db } from "../db";
import { cinemaTickets, jobs, lives } from "../db/schema";
import { createTestDb } from "../db/test-db";
import { TICKETS_LIMIT } from "./store";

const BASE = "https://dihaadi.test";
const json = { "content-type": "application/json" };
const env = { DEV_LOGIN: "1" } as unknown as Env;
/** 15:00 on a Thursday: the 16:30 show is next. */
const START = gameToReal({ year: 2027, month: 3, day: 4, hour: 15, minute: 0 });
const SHOW = "2027-3-4-2";

let db: Db;
let app: ReturnType<typeof createApp>;
let now: number;

beforeEach(() => {
  db = createTestDb();
  now = START;
  let ids = 0;
  app = createApp({
    presence: () => ({ ping: async () => "pong", fetch: async () => new Response(null) }),
    identify: async () => null,
    db: () => db,
    oauth: () => null,
    now: () => now,
    newId: () => `c${++ids}`,
  });
});

function call(cookie: string | null, method: string, path: string, body?: unknown) {
  return app.request(
    `${BASE}/api${path}`,
    {
      method,
      headers: { ...json, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}

/** A signed-in Player with ₹12,000 at Home in Laxmi Nagar, whose street has V3S Mall's gate. */
async function player(name = "Asha"): Promise<string> {
  const res = await call(null, "POST", "/auth/dev-login", { name });
  const header = res.headers.getSetCookie().find((h) => h.startsWith(`${SESSION_COOKIE}=`)) ?? "";
  const cookie = header.split(";")[0] ?? "";
  const life = { degreeId: "btech-cse", collegeTierId: "tier-1", cityId: "delhi", areaId: "laxmi-nagar" };
  expect((await call(cookie, "POST", "/life", life)).status).toBe(201);
  return cookie;
}

type Listing = { mall: { chain: string }; shows: ShowView[]; tickets: TicketView[] };

async function listing(cookie: string): Promise<Listing> {
  const res = await call(cookie, "GET", "/cinema/v3s-mall");
  expect(res.status).toBe(200);
  return (await res.json()) as Listing;
}

async function balance(cookie: string): Promise<number> {
  return ((await (await call(cookie, "GET", "/life")).json()) as { bankBalance: number }).bankBalance;
}

function freeSeat(show: ShowView | undefined, row = "E"): string {
  const seat = ALL_SEATS.find((s) => s.startsWith(row) && !show?.taken.includes(s));
  if (!seat) throw new Error("hall full");
  return seat;
}

describe("cinema", () => {
  it("lists the next shows with Delhi prices and seats already sold", async () => {
    const cookie = await player();
    const { mall, shows, tickets } = await listing(cookie);
    expect(mall.chain).toBe("Cinepolis");
    expect(shows[0]?.id).toBe(SHOW);
    expect(tickets).toEqual([]);
    for (const show of shows) {
      for (const p of Object.values(show.prices)) {
        expect(p).toBeGreaterThanOrEqual(PRICE_FLOOR);
        expect(p).toBeLessThanOrEqual(PRICE_CAP);
      }
      expect(show.taken.length).toBeGreaterThan(0);
    }
    expect((await call(cookie, "GET", "/cinema/parsvnath-inderlok")).status).toBe(404);
  });

  it("reads only a Player's newest tickets, however many old ones pile up", async () => {
    const cookie = await player("Hoarder");
    const playerId = (await db.select({ id: lives.playerId }).from(lives).get())?.id ?? "";
    const old = Array.from({ length: TICKETS_LIMIT + 25 }, (_, i) => ({
      id: `old-${i}`,
      playerId,
      mallId: "v3s-mall",
      showId: `old-show-${i}`,
      seat: "A1",
      price: 100,
      boughtAt: new Date(now - (1000 - i) * 60_000),
    }));
    // A few rows at a time: D1 binds at most 100 values a query.
    for (let i = 0; i < old.length; i += 10) await db.insert(cinemaTickets).values(old.slice(i, i + 10));
    const { tickets } = await listing(cookie);
    expect(tickets).toHaveLength(TICKETS_LIMIT);
    expect(tickets.at(-1)?.id).toBe(`old-${old.length - 1}`);
    expect(tickets[0]?.id).toBe(`old-${old.length - TICKETS_LIMIT}`);
  });

  it("sells a free seat once, charging the price, and never the same seat twice", async () => {
    const asha = await player("Asha");
    const show = (await listing(asha)).shows[0];
    const seat = freeSeat(show);
    const res = await call(asha, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, seat });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ticket: TicketView; bankBalance: number };
    expect(body.ticket.price).toBe(show?.prices.prime);
    expect(body.bankBalance).toBe(12000 - body.ticket.price);
    expect(await balance(asha)).toBe(body.bankBalance);

    const after = await listing(asha);
    expect(after.shows[0]?.taken).toContain(seat);
    expect(after.tickets.map((t) => t.seat)).toEqual([seat]);

    const ravi = await player("Ravi");
    const again = await call(ravi, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, seat });
    expect(again.status).toBe(409);
    expect(await balance(ravi)).toBe(12000);
  });

  it("sells a seat on the Udhaar card, leaving the bank balance alone", async () => {
    const asha = await player("Asha");
    expect(
      (await call(asha, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, seat: "E1", pay: "card" }))
        .status,
    ).toBe(409);
    const [me] = await db.select().from(lives);
    await db.insert(jobs).values({
      playerId: me?.playerId ?? "",
      companyId: "infosus",
      roleId: "software-engineer",
      level: "junior",
      title: "Systems Engineer",
      ctc: 400_000,
      workSchedule: { kind: "office" } as never,
      startedAt: new Date(now),
      startedGameDate: "2027-03-04",
    });
    expect((await call(asha, "POST", "/economy/card/apply", {})).status).toBe(201);
    const before = await balance(asha);
    const seat = freeSeat((await listing(asha)).shows[0]);
    const res = await call(asha, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, seat, pay: "card" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ticket: TicketView; bankBalance: number; paidBy: string };
    expect(body).toMatchObject({ bankBalance: before, paidBy: "card" });
    const economy = (await (await call(asha, "GET", "/economy")).json()) as { card: { unbilled: number } };
    expect(economy.card.unbilled).toBe(body.ticket.price);
    expect((await listing(asha)).tickets.map((t) => t.seat)).toEqual([seat]);
  });

  it("refuses seats sold to the public, made-up seats, shows long started and malls elsewhere", async () => {
    const cookie = await player();
    const show = showById("v3s-mall", SHOW);
    if (!show) throw new Error("no show");
    const sold = [...soldSeats("v3s-mall", show, "open")][0];
    const ticket = (body: object) =>
      call(cookie, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, ...body });
    expect((await ticket({ seat: sold })).status).toBe(409);
    expect((await ticket({ seat: "Z9" })).status).toBe(400);
    expect((await ticket({ showId: "2027-3-4-0", seat: "E1" })).status).toBe(409);
    const far = await call(cookie, "POST", "/cinema/ticket", { mallId: "select-citywalk", showId: SHOW, seat: "E1" });
    expect(far.status).toBe(404);
    expect(await balance(cookie)).toBe(12000);
  });

  it("gives the film's lift once, only after sitting through to the end", async () => {
    const cookie = await player();
    const seat = freeSeat((await listing(cookie)).shows[0], "H");
    const res = await call(cookie, "POST", "/cinema/ticket", { mallId: "v3s-mall", showId: SHOW, seat });
    const { ticket } = (await res.json()) as { ticket: TicketView };
    const show = showById("v3s-mall", SHOW);
    if (!show) throw new Error("no show");

    now = show.doorsAt;
    const atDoors = (await (await call(cookie, "GET", "/shop")).json()) as { needs: { energy: number } };
    now = addGameMinutes(show.startsAt, 60);
    const early = await call(cookie, "POST", "/cinema/watch", { ticketId: ticket.id });
    expect(early.status).toBe(409);

    // Sitting there with the game open: the HUD keeps reading needs, so none of the film is "away".
    for (let t = show.doorsAt; t < show.endsAt; t = addGameMinutes(t, 20)) {
      now = t;
      await call(cookie, "GET", "/shop");
    }
    now = show.endsAt;
    const done = await call(cookie, "POST", "/cinema/watch", { ticketId: ticket.id });
    expect(done.status).toBe(200);
    const body = (await done.json()) as { needs: { energy: number }; movie: string };
    expect(body.movie).toBe(show.movie.title);
    // A film is a rest: more Energy than at the doors, whatever the running time drained.
    expect(body.needs.energy).toBeGreaterThan(atDoors.needs.energy);
    const shop = (await (await call(cookie, "GET", "/shop")).json()) as { needs: { energy: number } };
    expect(shop.needs.energy).toBe(body.needs.energy);

    expect((await call(cookie, "POST", "/cinema/watch", { ticketId: ticket.id })).status).toBe(409);
    expect((await listing(cookie)).tickets[0]?.watched).toBe(true);
  });
});
