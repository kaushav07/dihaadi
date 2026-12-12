import { z } from "zod";
import { realToGame } from "../../shared/clock";
import { brokeWindow, gullyLift, gullyOpen, WINDOW_SHARE } from "../../shared/cricket/gully";
import {
  atDelhi,
  dayOrder,
  liveMatch,
  matchById,
  matchDayScene,
  STANDS,
  stadiumLift,
  stand,
  team,
  watchLift,
} from "../../shared/cricket/ipl";
import { addMood } from "../../shared/economy/family";
import { CRICKET_MEMORY, type EconomyState, type Move, notify } from "../../shared/economy/state";
import type { Change } from "./routes";

const GullyBody = z.object({ score: z.number().int().min(0).max(100) });
const TicketBody = z.object({
  matchId: z.string().min(6).max(12),
  stand: z.enum(STANDS.map((s) => s.id) as [string, ...string[]]),
});
const MatchBody = z.object({ matchId: z.string().min(6).max(12) });

/** The day's log key for a gully innings (one lift a game day), beside street events and animals. */
const GULLY_KEY = "gully";

const remember = (list: string[], id: string) => [...list, id].slice(-CRICKET_MEMORY);

/**
 * Cricket: a gully innings in a residential street when the kids are out (the mood lift and the
 * rare broken window are the server's), watching the league match on the dhaba TV while it is
 * on, buying a seat at the Dilli Gate Stadium for a Delhi home game, and going on the day.
 */
export function cricketRoutes(change: Change) {
  change("/cricket/gully", GullyBody, ({ body, state, ctx, now, month, playerId }) => {
    const { score } = body as z.infer<typeof GullyBody>;
    if (ctx.here.trip) return { error: "in_transit", status: 409 };
    const place = ctx.here.place.kind;
    if (place !== "home" && place !== "area") return { error: "no_gully_here", status: 409 };
    const t = realToGame(now);
    if (!gullyOpen(t)) return { error: "kids_not_out", status: 409 };
    const day = `${t.year}-${t.month}-${t.day}`;
    if (state.moodEvents[GULLY_KEY] === day) return { error: "already_played", status: 409 };
    const lift = gullyLift(score);
    const window = brokeWindow(playerId, day);
    const moves: Move[] = window
      ? [{ amount: -WINDOW_SHARE, note: "Gully cricket: Sharma ji ki khidki (sabne milke)" }]
      : [];
    let next: EconomyState = {
      ...state,
      mood: addMood(state.mood, lift, now),
      moodEvents: { ...state.moodEvents, [GULLY_KEY]: day },
    };
    if (window)
      next = notify(next, {
        month,
        kind: "home",
        text: "CHHANNN! Sharma ji ki khidki. Sab bhaage, phir sab wapas aaye. ₹200 sabne milke diye. Sharma ji ne ball wapas nahi di.",
      });
    // The glass is paid if there is money for it; else the uncles cover it this time.
    const pay = window && ctx.balance >= WINDOW_SHARE;
    return { state: next, moves: pay ? moves : [], result: { gully: { lift, window, score } } };
  });

  change("/cricket/watch", null, ({ state, now }) => {
    const m = liveMatch(realToGame(now));
    if (!m) return { error: "no_match_on", status: 409 };
    if (state.cricket.watched.includes(m.id)) return { error: "already_watched", status: 409 };
    const lift = watchLift(m);
    return {
      state: {
        ...state,
        mood: addMood(state.mood, lift, now),
        cricket: { ...state.cricket, watched: remember(state.cricket.watched, m.id) },
      },
      result: { watched: { matchId: m.id, lift, line: m.result.line } },
    };
  });

  change("/cricket/ticket", TicketBody, ({ body, state, now, month }) => {
    const b = body as z.infer<typeof TicketBody>;
    const m = matchById(b.matchId);
    const seat = stand(b.stand);
    if (!m || !seat) return { error: "unknown_match", status: 404 };
    if (!atDelhi(m)) return { error: "not_in_delhi", status: 409 };
    const t = realToGame(now);
    // Sales close at the toss: after 7 pm on match day there is nothing left to buy.
    if (dayOrder(m) < dayOrder(t) || (dayOrder(m) === dayOrder(t) && t.hour >= 19))
      return { error: "sales_closed", status: 409 };
    if (state.cricket.tickets.some((x) => x.matchId === m.id)) return { error: "already_have_ticket", status: 409 };
    const today = dayOrder(t);
    const tickets = [
      ...state.cricket.tickets.filter((x) => {
        const old = matchById(x.matchId);
        return old !== null && dayOrder(old) >= today;
      }),
      { matchId: m.id, stand: seat.id },
    ];
    const away = team(m.away).name;
    return {
      state: notify(
        { ...state, cricket: { ...state.cricket, tickets } },
        {
          month,
          kind: "home",
          text: `Ticket booked: Dilli Dhurandhars vs ${away}, ${seat.name}. QR screenshot le lo.`,
        },
      ),
      moves: [{ amount: -seat.price, note: `Match ticket: DD vs ${m.away} (${seat.name})` }],
    };
  });

  change("/cricket/attend", MatchBody, ({ body, state, ctx, now }) => {
    const { matchId } = body as z.infer<typeof MatchBody>;
    const m = liveMatch(realToGame(now));
    if (!m || m.id !== matchId) return { error: "no_match_on", status: 409 };
    if (!state.cricket.tickets.some((x) => x.matchId === m.id)) return { error: "no_ticket", status: 409 };
    if (state.cricket.attended.includes(m.id)) return { error: "already_attended", status: 409 };
    if (ctx.here.trip) return { error: "in_transit", status: 409 };
    const lift = stadiumLift(m);
    return {
      state: {
        ...state,
        mood: addMood(state.mood, lift, now),
        cricket: {
          ...state.cricket,
          attended: remember(state.cricket.attended, m.id),
          // Being there counts as watching too.
          watched: remember(state.cricket.watched, m.id),
        },
      },
      result: { attended: { matchId: m.id, lift, scene: matchDayScene(m) } },
    };
  });
}
