import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Hono } from "hono";
import { z } from "zod";
import { canBook, pairOfSeats, soldSeats, ticketPrice, upcomingShows } from "../../shared/cinema";
import { realToGame } from "../../shared/clock";
import { addMood } from "../../shared/economy/family";
import {
  announceLine,
  CLEAN_ENERGY,
  farewellGifts,
  happinessOf,
  MEAL_PLACES,
  MEAL_PRICE,
  PICKUP_HOURS,
  SIGHT_HOURS,
  SIGHTS,
  VISIT_START,
  type Visit,
  type VisitState,
  visitOn,
  visitPhase,
} from "../../shared/economy/family-visit";
import { countMilestone, type EconomyState, notify, type Rishte } from "../../shared/economy/state";
import { eat, type Needs } from "../../shared/needs";
import {
  addAffection,
  affectionLabel,
  afterDate,
  awkwardMoments,
  canGoOfficial,
  chatFor,
  DATE_SPOTS,
  DATING_START,
  type DateSpot,
  dateBill,
  dateSpotById,
  forPronoun,
  MATCHES,
  type Match,
  matchById,
  meetBlocker,
  OFFICIAL_MOOD,
  playDate,
  playerPays,
} from "../../shared/social/dating";
import type { FriendId } from "../../shared/social/friend-ids";
import { levelOf } from "../../shared/social/friends";
import {
  DECLINE_POINTS,
  ENVELOPE_PRICE,
  type Invite,
  inviteById,
  invitesOn,
  OUTFIT_RENT,
  playNight,
  RSVP_START,
  type Rsvp,
  relativeFor,
  SHAGUN_AMOUNTS,
  skipCost,
  WEDDING_WEAR,
  weddingPhase,
  type Ymd,
} from "../../shared/social/weddings";
import { placeKey } from "../../shared/travel";
import { hourOf } from "../../shared/world/hours";
import { malls, zonesAt } from "../../shared/world/zones";
import { cinemaStore } from "../cinema/store";
import type { Db } from "../db";
import { cinemaTickets, playerEconomy, playerItems } from "../db/schema";
import { friendStore } from "../friends/store";
import { needsNow } from "../shop/needs-now";
import { needsWrite } from "../shop/store";
import type { ChangeFn, Decision, EconomyContext } from "./routes";
import type { Guard } from "./store";

/**
 * Rishte: dating, wedding invites and Mummy-Papa's visits, all kept in the economy document and
 * changed through the economy's revision-guarded `change`. Friendship points, needs and the bag
 * (Mummy's ladoo) are written in the same batch, guarded by the save.
 */

const ymdOf = (now: number): Ymd => {
  const t = realToGame(now);
  return { year: t.year, month: t.month, day: t.day };
};
const dayKey = (d: Ymd) => `${d.year}-${d.month}-${d.day}`;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const inHours = (h: { from: number; to: number }, hour: number) => hour >= h.from && hour < h.to;

/** Where the Player stands, as a street key (Home is the home Area's street), or null in transit. */
function streetOf(ctx: EconomyContext): string | null {
  if (ctx.here.trip) return null;
  return ctx.here.place.kind === "home" ? `area:${ctx.life.areaId}` : placeKey(ctx.here.place);
}

/** A mall with a multiplex on this street, for the movie date. */
function cinemaHere(street: string): { id: string; chain: string; status: "open" | "dying" | "dead" } | null {
  const [kind, id] = street.split(":") as ["area" | "hub" | "station", string];
  for (const z of zonesAt({ kind, id })) {
    if (z.kind !== "mall") continue;
    const mall = malls.find((m) => m.id === z.id);
    if (mall?.multiplex && mall.status !== "dead") return { id: mall.id, chain: mall.multiplex, status: mall.status };
  }
  return null;
}

async function levelsOf(db: Db, playerId: string): Promise<Partial<Record<FriendId, number>>> {
  const rows = await friendStore(db).friendships(playerId);
  return Object.fromEntries(rows.map((r) => [r.friendId, levelOf(r.points)]));
}

async function ownsWeddingWear(db: Db, playerId: string): Promise<boolean> {
  const row = await db
    .select({ id: playerItems.id })
    .from(playerItems)
    .where(and(eq(playerItems.playerId, playerId), inArray(playerItems.itemId, WEDDING_WEAR)))
    .get();
  return row !== undefined;
}

/** Needs after a lift or a cost, and the statement that saves them with the commit. */
async function needsChange(db: Db, playerId: string, now: number, delta: Needs) {
  const needs = eat(await needsNow(db, playerId, now), delta);
  return { needs, write: (g: Guard) => needsWrite(db, playerId, needs, now, g) };
}

const withRishte = (state: EconomyState, rishte: Partial<Rishte>): EconomyState => ({
  ...state,
  rishte: { ...state.rishte, ...rishte },
});

const since = (ctx: EconomyContext) => ymdOf(ctx.life.createdAt.getTime());

/** The visit on now, if one is announced and not over. */
function currentVisit(ctx: EconomyContext, playerId: string, now: number): Visit | null {
  return visitOn(playerId, ymdOf(now), since(ctx));
}

function matchWords(match: Match) {
  return {
    id: match.id,
    name: match.name,
    emoji: match.emoji,
    via: match.via,
    introducer: match.introducer ?? null,
    about: match.about,
    hello: forPronoun(match.hello, match.pronoun),
  };
}

function spotWords(spot: DateSpot, match: Match | undefined, datesBefore: number) {
  const say = (t: string) => (match ? forPronoun(t, match.pronoun) : t);
  return {
    id: spot.id,
    name: spot.name,
    ask: say(spot.ask),
    places: spot.places,
    hours: spot.hours,
    total: dateBill(spot),
    split: playerPays(spot, "split"),
    awkward: awkwardMoments(spot, datesBefore).map((m) => ({ line: m.line, choices: m.choices.map((c) => c.text) })),
  };
}

function inviteWords(invite: Invite, rsvp: Rsvp | undefined, today: Ymd) {
  const q = relativeFor(invite);
  return {
    id: invite.id,
    host: invite.host,
    from: invite.from,
    couple: invite.couple,
    venue: invite.venue,
    date: invite.date,
    hours: invite.hours,
    card: invite.card,
    phase: weddingPhase(invite, today),
    rsvp: rsvp ?? null,
    owes: skipCost(invite, rsvp, today),
    relative: { who: q.who, line: q.line, choices: q.choices.map((c) => c.text) },
  };
}

/** The Rishte app's whole view. */
export async function rishteView(db: Db, ctx: EconomyContext, playerId: string, now: number) {
  const state = ctx.state;
  const today = ymdOf(now);
  const d = state.rishte.dating;
  const [levels, outings] = await Promise.all([levelsOf(db, playerId), friendStore(db).outingsDone(playerId)]);
  const match = d.match ? matchById(d.match) : undefined;
  const facts = { hasJob: ctx.job !== null, outings, levels };
  const chat = match ? chatFor(match.id, dayKey(today)) : null;
  const visit = currentVisit(ctx, playerId, now);
  const vs = visit ? (state.rishte.visits[visit.id] ?? VISIT_START) : null;
  return {
    today,
    dating: {
      ...d,
      label: affectionLabel(d.affection),
      match: match ? matchWords(match) : null,
      canOfficial: canGoOfficial(d),
      chattedToday: d.lastChat === dayKey(today),
      datedToday: d.lastDate === dayKey(today),
      chat:
        chat && match
          ? {
              line: forPronoun(chat.line, match.pronoun),
              replies: chat.replies.map((r) => r.text),
            }
          : null,
      matches: MATCHES.map((m) => ({ ...matchWords(m), blocker: meetBlocker(m, facts) })),
      spots: DATE_SPOTS.map((s) => spotWords(s, match, d.dates)),
    },
    weddings: invitesOn(playerId, today, levels).map((i) => inviteWords(i, state.rishte.weddings[i.id], today)),
    outfitRent: OUTFIT_RENT,
    shagun: SHAGUN_AMOUNTS,
    visit:
      visit && vs
        ? {
            ...visit,
            phase: visitPhase(visit, today),
            state: vs,
            happiness: happinessOf(vs),
            line: announceLine(visit),
            sights: SIGHTS.map((s) => ({ id: s.id, name: s.name, places: s.places, fee: s.fee })),
            mealPlaces: MEAL_PLACES,
            mealPrice: MEAL_PRICE,
          }
        : null,
  };
}

const OptInBody = z.object({ on: z.boolean() });
const MeetBody = z.object({ matchId: z.string().min(1).max(20) });
const ReplyIndex = z.object({ reply: z.number().int().min(0).max(2) });
const DateBody = z.object({
  spotId: z.string().min(1).max(40),
  answers: z.array(z.number().int().min(0).max(2)).max(3),
  bill: z.enum(["split", "treat"]),
});
const InviteBody = z.object({ inviteId: z.string().min(1).max(40) });
const RsvpBody = InviteBody.extend({ going: z.boolean() });
const OutfitBody = InviteBody.extend({ mode: z.enum(["own", "rent"]) });
const ShagunBody = InviteBody.extend({ amount: z.number().int() });
const AttendBody = InviteBody.extend({
  taps: z.array(z.number().min(-10_000).max(60_000)).max(64),
  answer: z.number().int().min(0).max(2),
});
const SightBody = z.object({ sightId: z.string().min(1).max(30) });

type Err = Extract<Decision, { error: string }>;
const err = (error: string, status: Err["status"] = 409): Err => ({ error, status });

/** Registers the Rishte routes on the economy app: `GET /rishte` and the `POST /rishte/...` changes. */
export function rishteRoutes(
  app: Hono<{ Bindings: Env; Variables: { playerId: string } }>,
  change: ChangeFn,
  load: (db: Db, playerId: string, now: number) => Promise<EconomyContext | null>,
  deps: { db: (env: Env) => Db; now: () => number },
) {
  app.get("/rishte", async (c) => {
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const ctx = await load(db, playerId, now);
    if (!ctx) return c.json({ error: "no_life" }, 404);
    return c.json(await rishteView(db, ctx, playerId, now));
  });

  // ---- Dating ----

  change("/rishte/dating/opt-in", OptInBody, ({ body, state }) => {
    const { on } = body as z.infer<typeof OptInBody>;
    // Opting out ends things kindly: back to single, no hard feelings, nothing owed.
    const dating = on ? { ...state.rishte.dating, optIn: true } : { ...DATING_START };
    return { state: withRishte(state, { dating }), result: { optIn: on } };
  });

  change("/rishte/dating/meet", MeetBody, async ({ body, state, ctx, db, playerId, month }) => {
    const d = state.rishte.dating;
    if (!d.optIn) return err("not_opted_in");
    if (d.status !== "single") return err("already_seeing");
    const match = matchById((body as z.infer<typeof MeetBody>).matchId);
    if (!match) return err("unknown_match", 404);
    const [levels, outings] = await Promise.all([levelsOf(db, playerId), friendStore(db).outingsDone(playerId)]);
    const blocker = meetBlocker(match, { hasJob: ctx.job !== null, outings, levels });
    if (blocker) return err(blocker);
    const dating = { ...DATING_START, optIn: true, match: match.id, status: "talking" as const, affection: 10 };
    return {
      state: notify(withRishte(state, { dating }), {
        month,
        kind: "family",
        text: `${match.name}: "${forPronoun(match.hello, match.pronoun)}"`,
      }),
      result: { met: matchWords(match) },
    };
  });

  change("/rishte/dating/chat", ReplyIndex, ({ body, state, now }) => {
    const d = state.rishte.dating;
    const match = d.match ? matchById(d.match) : undefined;
    if (!match || d.status === "single") return err("no_one");
    const day = dayKey(ymdOf(now));
    if (d.lastChat === day) return err("chatted_today");
    const prompt = chatFor(match.id, day);
    const reply = prompt.replies[(body as z.infer<typeof ReplyIndex>).reply];
    if (!reply) return err("bad_reply");
    const dating = { ...addAffection(d, reply.affection), lastChat: day };
    return {
      state: { ...withRishte(state, { dating }), mood: addMood(state.mood, 2, now) },
      result: { chat: { back: forPronoun(reply.back, match.pronoun), affection: reply.affection } },
    };
  });

  change("/rishte/dating/date", DateBody, async ({ body, state, ctx, now, db, playerId, month }) => {
    const b = body as z.infer<typeof DateBody>;
    const d = state.rishte.dating;
    const match = d.match ? matchById(d.match) : undefined;
    if (!match || d.status === "single") return err("no_one");
    const base = dateSpotById(b.spotId);
    if (!base) return err("unknown_spot", 404);
    const today = ymdOf(now);
    if (d.lastDate === dayKey(today)) return err("dated_today");
    const street = streetOf(ctx);
    if (!street) return err("in_transit");
    if (!inHours(base.hours, hourOf(realToGame(now)))) return err("wrong_hour");
    let spot = base;
    let film: string | null = null;
    let booked: { showId: string; mallId: string; pair: [string, string]; each: number } | null = null;
    if (base.places === "mall") {
      const cinema = cinemaHere(street);
      if (!cinema) return err("wrong_place");
      // Real multiplex prices: two prime seats at this hour, and the date-sized popcorn.
      const t = realToGame(now);
      const seats = 2 * ticketPrice(cinema.chain, "E1", t);
      // The date books the next show's seats for real: two side by side, in the hall's own seat map.
      const show = upcomingShows(cinema.id, now, 5).find((sh) => canBook(sh, now));
      film = show?.movie.title ?? null;
      if (show) {
        const taken = soldSeats(cinema.id, show, cinema.status);
        for (const r of await cinemaStore(db).taken(cinema.id, [show.id])) taken.add(r.seat);
        const pair = pairOfSeats(taken);
        if (pair) booked = { showId: show.id, mallId: cinema.id, pair, each: ticketPrice(cinema.chain, pair[0], t) };
      }
      spot = {
        ...base,
        bill: [
          { label: `Tickets x2 (${cinema.chain}, prime)`, price: seats },
          ...base.bill.filter((i) => !i.label.startsWith("Tickets")),
        ],
      };
    } else if (!base.places.includes(street)) return err("wrong_place");
    const outcome = playDate(spot, d, b.answers, b.bill);
    if (outcome.pays > ctx.balance) return { error: "insufficient_funds", status: 402, extra: { price: outcome.pays } };
    const dating = afterDate(d, spot, outcome, dayKey(today));
    const lift = await needsChange(db, playerId, now, { bhookh: 15, energy: -spot.energy });
    const note =
      b.bill === "treat"
        ? `${spot.name} (treat, with ${match.name})`
        : `UPI to ${match.name}: ${spot.name} (aadha-aadha)`;
    let s: EconomyState = { ...withRishte(state, { dating }), mood: addMood(state.mood, outcome.mood, now) };
    if (d.status === "talking") s = notify(s, { month, kind: "family", text: `Pehli date with ${match.name}! 💗` });
    return {
      state: s,
      moves: [{ amount: -outcome.pays, note }],
      extra: (g) => [
        lift.write(g),
        ...(booked ? booked.pair.map((seat, n) => bookSeat(db, playerId, booked, seat, n, now, g)) : []),
      ],
      result: {
        date: {
          seats: booked?.pair ?? null,
          spot: spot.id,
          scene: spot.scene,
          film,
          replies: outcome.replies.map((r) => forPronoun(r, match.pronoun)),
          bill: { items: spot.bill, total: dateBill(spot), paid: outcome.pays, how: b.bill },
          affection: outcome.affection,
          mood: outcome.mood,
        },
        needs: lift.needs,
      },
    };
  });

  change("/rishte/dating/official", null, ({ state, now, month }) => {
    const d = state.rishte.dating;
    const match = d.match ? matchById(d.match) : undefined;
    if (!match || !canGoOfficial(d)) return err("not_yet");
    const dating = { ...d, status: "official" as const };
    return {
      state: notify(
        { ...withRishte(state, { dating }), mood: addMood(state.mood, OFFICIAL_MOOD, now) },
        {
          month,
          kind: "family",
          text: `${match.name} ne 'haan' bola! Ab official 💞 (Mummy ko kaise pata chala? Pata chal jaata hai.)`,
        },
      ),
      result: { official: { name: match.name } },
    };
  });

  // ---- Weddings ----

  /** The invite named in the body, as the Player sees it today. */
  async function invite(db: Db, playerId: string, now: number, id: string): Promise<Invite | Err> {
    const today = ymdOf(now);
    const found = inviteById(playerId, id, today);
    if (!found) return err("unknown_invite", 404);
    const levels = await levelsOf(db, playerId);
    if (!invitesOn(playerId, today, levels).some((i) => i.id === id)) return err("not_invited");
    return found;
  }

  const rsvpOf = (state: EconomyState, id: string): Rsvp => state.rishte.weddings[id] ?? { ...RSVP_START };
  const withRsvp = (state: EconomyState, id: string, rsvp: Rsvp) =>
    withRishte(state, { weddings: { ...state.rishte.weddings, [id]: rsvp } });

  change("/rishte/wedding/rsvp", RsvpBody, async ({ body, state, now, db, playerId, month }) => {
    const b = body as z.infer<typeof RsvpBody>;
    const inv = await invite(db, playerId, now, b.inviteId);
    if ("error" in inv) return inv;
    if (weddingPhase(inv, ymdOf(now)) === "over") return err("wedding_over");
    const rsvp = rsvpOf(state, inv.id);
    if (rsvp.attended || rsvp.settled) return err("already_answered");
    if (b.going) {
      return {
        state: notify(withRsvp(state, inv.id, { ...rsvp, going: true }), {
          month,
          kind: "family",
          text: `${inv.from}: "Aana pakka! 🙏" (${inv.venue.name}, ${inv.date.day}/${inv.date.month})`,
        }),
      };
    }
    // A no: a friend minds a little, right away; a cousin's is forgiven (Mummy sighs).
    const cost = inv.host === "cousin" ? 0 : DECLINE_POINTS;
    const host = inv.host;
    return {
      state: withRsvp(state, inv.id, { ...rsvp, going: false, settled: true }),
      extra: host !== "cousin" && cost > 0 ? (g) => [friendStore(db).pointsWrite(playerId, host, -cost, g)] : undefined,
      result: { declined: { points: -cost } },
    };
  });

  change("/rishte/wedding/outfit", OutfitBody, async ({ body, state, now, db, playerId }) => {
    const b = body as z.infer<typeof OutfitBody>;
    const inv = await invite(db, playerId, now, b.inviteId);
    if ("error" in inv) return inv;
    const rsvp = rsvpOf(state, inv.id);
    if (!rsvp.going) return err("not_going");
    if (rsvp.outfit) return err("already_dressed");
    if (weddingPhase(inv, ymdOf(now)) === "over") return err("wedding_over");
    if (b.mode === "own") {
      if (!(await ownsWeddingWear(db, playerId))) return err("no_wedding_wear");
      return { state: withRsvp(state, inv.id, { ...rsvp, outfit: "own" }) };
    }
    return {
      state: withRsvp(state, inv.id, { ...rsvp, outfit: "rented" }),
      moves: [{ amount: -OUTFIT_RENT, note: "Sherwani/lehenga on rent, Karol Bagh (one night)" }],
    };
  });

  change("/rishte/wedding/shagun", ShagunBody, async ({ body, state, now, db, playerId }) => {
    const b = body as z.infer<typeof ShagunBody>;
    if (!(SHAGUN_AMOUNTS as readonly number[]).includes(b.amount)) return err("bad_amount");
    const inv = await invite(db, playerId, now, b.inviteId);
    if ("error" in inv) return inv;
    const rsvp = rsvpOf(state, inv.id);
    if (!rsvp.going) return err("not_going");
    if (rsvp.shagun > 0) return err("already_packed");
    if (weddingPhase(inv, ymdOf(now)) === "over") return err("wedding_over");
    return {
      state: withRsvp(state, inv.id, { ...rsvp, shagun: b.amount }),
      moves: [{ amount: -(b.amount + ENVELOPE_PRICE), note: `Shagun ka lifafa: ${rupees(b.amount)} (${inv.couple})` }],
    };
  });

  change("/rishte/wedding/attend", AttendBody, async ({ body, state, ctx, now, db, playerId, month }) => {
    const b = body as z.infer<typeof AttendBody>;
    const inv = await invite(db, playerId, now, b.inviteId);
    if ("error" in inv) return inv;
    const rsvp = rsvpOf(state, inv.id);
    if (!rsvp.going) return err("not_going");
    if (rsvp.attended) return err("already_attended");
    if (weddingPhase(inv, ymdOf(now)) !== "tonight") return err("not_tonight");
    if (!inHours(inv.hours, hourOf(realToGame(now)))) return err("wrong_hour");
    const street = streetOf(ctx);
    if (!street) return err("in_transit");
    if (street !== inv.venue.place) return err("wrong_place");
    const night = playNight(inv, rsvp, b.taps, b.answer);
    const lift = await needsChange(db, playerId, now, { bhookh: night.bhookh, energy: night.energy });
    const host = inv.host;
    const s = countMilestone(
      {
        ...withRsvp(state, inv.id, { ...rsvp, attended: true, settled: true }),
        mood: addMood(state.mood, night.mood, now),
      },
      "weddings",
    );
    return {
      state: notify(s, { month, kind: "family", text: `${inv.couple}: shaadi mubarak! Photos aa gayi 📸` }),
      extra: (g) => [
        lift.write(g),
        ...(host !== "cousin" ? [friendStore(db).pointsWrite(playerId, host, night.points, g)] : []),
      ],
      result: { night, needs: lift.needs },
    };
  });

  /** Takes the Friendship cost of friends' weddings missed (once each); the app calls it on open. */
  change("/rishte/wedding/settle", null, async ({ state, now, db, playerId }) => {
    const today = ymdOf(now);
    const levels = await levelsOf(db, playerId);
    const owed = invitesOn(playerId, today, levels)
      .map((i) => ({ i, cost: skipCost(i, state.rishte.weddings[i.id], today) }))
      .filter((o): o is { i: Invite; cost: number } => o.cost !== null);
    if (owed.length === 0) return err("nothing_owed");
    let s = state;
    const writes: ((g: Guard) => BatchItem<"sqlite">)[] = [];
    for (const { i, cost } of owed) {
      s = withRsvp(s, i.id, { ...rsvpOf(s, i.id), settled: true });
      const host = i.host;
      if (host !== "cousin") writes.push((g) => friendStore(db).pointsWrite(playerId, host, -cost, g));
    }
    return {
      state: s,
      extra: (g) => writes.map((w) => w(g)),
      result: { missed: owed.map((o) => ({ id: o.i.id, from: o.i.from, points: -o.cost })) },
    };
  });

  // ---- Family visit ----

  function visitNow(ctx: EconomyContext, playerId: string, now: number): { visit: Visit; vs: VisitState } | Err {
    const visit = currentVisit(ctx, playerId, now);
    if (!visit) return err("no_visit");
    const vs = ctx.state.rishte.visits[visit.id] ?? { ...VISIT_START };
    if (vs.done) return err("visit_over");
    return { visit, vs };
  }

  const withVisit = (state: EconomyState, id: string, vs: VisitState) =>
    withRishte(state, { visits: { ...state.rishte.visits, [id]: vs } });

  change("/rishte/visit/clean", null, async ({ state, ctx, now, db, playerId }) => {
    const v = visitNow(ctx, playerId, now);
    if ("error" in v) return v;
    if (visitPhase(v.visit, ymdOf(now)) === "leaving") return err("visit_over");
    if (v.vs.cleaned) return err("already_clean");
    if (ctx.here.trip || ctx.here.place.kind !== "home") return err("not_home");
    const tired = await needsChange(db, playerId, now, { bhookh: 0, energy: CLEAN_ENERGY });
    return {
      state: { ...withVisit(state, v.visit.id, { ...v.vs, cleaned: true }), mood: addMood(state.mood, 2, now) },
      extra: (g) => [tired.write(g)],
      result: { needs: tired.needs },
    };
  });

  change("/rishte/visit/pickup", null, ({ state, ctx, now, playerId }) => {
    const v = visitNow(ctx, playerId, now);
    if ("error" in v) return v;
    if (v.vs.pickedUp) return err("already_picked_up");
    if (visitPhase(v.visit, ymdOf(now)) !== "arriving") return err("not_today");
    if (!inHours(PICKUP_HOURS, hourOf(realToGame(now)))) return err("wrong_hour");
    if (streetOf(ctx) !== v.visit.arrival.place) return err("wrong_place");
    return {
      state: { ...withVisit(state, v.visit.id, { ...v.vs, pickedUp: true }), mood: addMood(state.mood, 5, now) },
      result: { line: "Mummy ne dekhte hi gale lagaya. Papa ne bag uthane nahi diya. 'Patle ho gaye ho!'" },
    };
  });

  change("/rishte/visit/show", SightBody, ({ body, state, ctx, now, playerId }) => {
    const v = visitNow(ctx, playerId, now);
    if ("error" in v) return v;
    const sight = SIGHTS.find((s) => s.id === (body as z.infer<typeof SightBody>).sightId);
    if (!sight) return err("unknown_sight", 404);
    if (!v.vs.pickedUp) return err("not_picked_up");
    if (visitPhase(v.visit, ymdOf(now)) === "leaving") return err("visit_over");
    if (v.vs.seen.includes(sight.id)) return err("already_seen");
    if (!inHours(SIGHT_HOURS, hourOf(realToGame(now)))) return err("wrong_hour");
    const street = streetOf(ctx);
    if (!street || !sight.places.includes(street)) return err("wrong_place");
    return {
      state: {
        ...withVisit(state, v.visit.id, { ...v.vs, seen: [...v.vs.seen, sight.id] }),
        mood: addMood(state.mood, 4, now),
      },
      moves: sight.fee > 0 ? [{ amount: -sight.fee, note: `${sight.name} tickets x3` }] : [],
      result: { sight: { id: sight.id, line: sight.line } },
    };
  });

  change("/rishte/visit/meal", null, async ({ state, ctx, now, db, playerId }) => {
    const v = visitNow(ctx, playerId, now);
    if ("error" in v) return v;
    if (!v.vs.pickedUp) return err("not_picked_up");
    if (v.vs.meal) return err("already_ate");
    if (visitPhase(v.visit, ymdOf(now)) === "leaving") return err("visit_over");
    const street = streetOf(ctx);
    if (!street || !MEAL_PLACES.includes(street)) return err("wrong_place");
    const full = await needsChange(db, playerId, now, { bhookh: 50, energy: 5 });
    return {
      state: { ...withVisit(state, v.visit.id, { ...v.vs, meal: true }), mood: addMood(state.mood, 5, now) },
      moves: [{ amount: -MEAL_PRICE, note: "Family dinner for three (Papa tried to pay, you won)" }],
      extra: (g) => [full.write(g)],
      result: { needs: full.needs },
    };
  });

  change("/rishte/visit/farewell", null, ({ state, ctx, now, db, playerId, month }) => {
    const v = visitNow(ctx, playerId, now);
    if ("error" in v) return v;
    if (!v.vs.pickedUp) return err("not_picked_up");
    if (visitPhase(v.visit, ymdOf(now)) === "arriving") return err("too_soon");
    const happiness = happinessOf(v.vs);
    const gifts = farewellGifts(happiness);
    const s = countMilestone(
      {
        ...withVisit(state, v.visit.id, { ...v.vs, done: true, happiness }),
        mood: addMood(state.mood, gifts.mood, now),
      },
      "visits",
    );
    const at = new Date(now);
    return {
      state: notify(s, { month, kind: "family", text: gifts.line }),
      moves: [{ amount: gifts.money, note: "Mummy ne bag mein rakhe: 'emergency ke liye'" }],
      extra: (g) =>
        gifts.items.map((itemId, n) =>
          db.insert(playerItems).select(
            db
              .select({
                id: sqlText(`${playerId}:${v.visit.id}:${n}`, "id"),
                playerId: sqlText(playerId, "player_id"),
                itemId: sqlText(itemId, "item_id"),
                source: sqlText("mummy", "source"),
                availableAt: sqlNum(at.getTime(), "available_at"),
              })
              .from(playerEconomy)
              .where(and(eq(playerEconomy.playerId, playerId), g)),
          ),
        ),
      result: { farewell: { ...gifts, happiness } },
    };
  });
}

/** One of the date's two cinema seats, held in the Player's name (the bill already paid for them). */
function bookSeat(
  db: Db,
  playerId: string,
  s: { showId: string; mallId: string; each: number },
  seat: string,
  n: number,
  now: number,
  g: Guard,
): BatchItem<"sqlite"> {
  return db.insert(cinemaTickets).select(
    db
      .select({
        id: sqlText(`${playerId}:date:${s.showId}:${n}`, "id"),
        playerId: sqlText(playerId, "player_id"),
        mallId: sqlText(s.mallId, "mall_id"),
        showId: sqlText(s.showId, "show_id"),
        seat: sqlText(seat, "seat"),
        price: sqlNum(s.each, "price"),
        boughtAt: sqlNum(now, "bought_at"),
        watchedAt: sql<null>`null`.as("watched_at"),
      })
      .from(playerEconomy)
      .where(and(eq(playerEconomy.playerId, playerId), g)),
  );
}

const sqlText = (v: string, as: string) => sql<string>`${v}`.as(as);
const sqlNum = (v: number, as: string) => sql<number>`${v}`.as(as);
