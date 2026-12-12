import { Hono } from "hono";
import { z } from "zod";
import { addGameMinutes } from "../../shared/clock";
import { ncrMap } from "../../shared/map";
import { metroNetwork } from "../../shared/metro";
import { hopMinutes, premiumFare, tableFare } from "../../shared/metro-fares";
import {
  CARD,
  cardFare,
  gameMoment,
  hopsBetween,
  inService,
  metroFacts,
  metroRideMinutes,
  stationsRidden,
  validRecharge,
} from "../../shared/metro-rules";
import { journeyFare, tokenStationIds } from "../../shared/metro-trip";
import { defaultSystem, gateSystem, qrFare, RRTS_LINE, rrtsFare, systemsAt } from "../../shared/rrts";
import { MapId } from "../../shared/schema/map";
import { arrivalTime } from "../../shared/travel";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import type { Db } from "../db";
import { inClass } from "../learning/in-class";
import { lifeStore } from "../life/store";
import { locationStore } from "../location/store";
import { metroStore } from "./store";

const network = metroNetwork(ncrMap);

const CardBody = z.object({ value: z.number().int() });
const RechargeBody = z.object({ amount: z.number().int() });
const TokenBody = z.object({ toStationId: MapId });
const SystemSchema = z.enum(["dmrc", "rrts"]);
const TapInBody = z.object({
  media: z.enum(["card", "token", "qr"]),
  /** Whose gates: the metro's or Namo Bharat's; left out, the station's first (the metro's at an interchange). */
  system: SystemSchema.optional(),
});
const TapOutBody = z.object({ system: SystemSchema.optional() });
const QrBody = z.object({
  /** Left out at an RRTS ticket machine: from here. Set when buying on the phone. */
  fromStationId: MapId.optional(),
  toStationId: MapId,
  premium: z.boolean().default(false),
});
const RideBody = z.object({
  lineId: MapId,
  toStationId: MapId,
  /** Namo Bharat only: ride in the premium coach, paying the difference at boarding. */
  premium: z.boolean().default(false),
});

/** Real ms before `now` a token must have been bought after to still open a gate. */
function tokenLiveSince(now: number): number {
  return now - (addGameMinutes(now, metroFacts.token.entryWithinMinutes) - now);
}

/**
 * The Delhi Metro's ticketing (`/api/metro`): buy a Smart Card or a token at a station's counter,
 * recharge the card, tap in at the AFC gates, ride a line, tap out (where the fare is taken).
 * Namo Bharat has its own gates: a QR ticket (`POST /qr`, at its machines or on the phone) or the
 * card (NCMC) opens them, a token does not, and its trains board only from inside them.
 * Every money move is atomic (see metroStore). The Player must be standing at the station, not
 * on a trip; the clock and the timetable decide whether trains run.
 */
export function metroRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  /** The station the Player is standing in, or an error response. */
  async function atStation(db: Db, playerId: string, now: number) {
    const life = await lifeStore(db).get(playerId);
    if (!life) return { error: "no_life", status: 404 } as const;
    const here = await locationStore(db).get(playerId, now);
    if (here.trip) return { error: "in_transit", status: 409 } as const;
    if (here.place.kind !== "station") return { error: "not_at_station", status: 409 } as const;
    return { stationId: here.place.id, life } as const;
  }

  app.get("/", async (c) => {
    const db = deps.db(c.env);
    const now = deps.now();
    const state = await metroStore(db).get(c.get("playerId"));
    // An expired token is waste paper: the counter should sell a fresh one, not say "you have one".
    const token = state.token && state.token.boughtAt > tokenLiveSince(now) ? state.token : null;
    return c.json({ ...state, token, now });
  });

  app.post("/card", async (c) => {
    const body = CardBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success || !validRecharge(body.data.value, 0, true)) return c.json({ error: "invalid_amount" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const at = await atStation(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const store = metroStore(db);
    if ((await store.get(playerId)).card) return c.json({ error: "has_card" }, 409);
    const price = CARD.deposit + body.data.value;
    const bankBalance = await store.buyCard(playerId, CARD.deposit, body.data.value, now);
    if (bankBalance === null) {
      if ((await store.get(playerId)).card) return c.json({ error: "has_card" }, 409);
      return c.json({ error: "insufficient_funds", price }, 402);
    }
    return c.json({ ...(await store.get(playerId)), bankBalance, price }, 201);
  });

  app.post("/card/recharge", async (c) => {
    const body = RechargeBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_amount" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const at = await atStation(db, playerId, deps.now());
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const store = metroStore(db);
    const card = (await store.get(playerId)).card;
    if (!card) return c.json({ error: "no_card" }, 409);
    if (!validRecharge(body.data.amount, card.balance)) return c.json({ error: "invalid_amount" }, 400);
    const done = await store.recharge(playerId, body.data.amount, CARD.maxBalance);
    if (!done) return c.json({ error: "insufficient_funds", price: body.data.amount }, 402);
    return c.json({ ...(await store.get(playerId)), bankBalance: done.bank }, 201);
  });

  app.post("/token", async (c) => {
    const body = TokenBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const at = await atStation(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    if (body.data.toStationId === at.stationId) return c.json({ error: "same_station" }, 400);
    if (!tokenStationIds(ncrMap, at.stationId).has(body.data.toStationId)) return c.json({ error: "no_route" }, 400);
    const fare = journeyFare(network, at.stationId, body.data.toStationId);
    if (fare === null) return c.json({ error: "no_route" }, 400);
    const store = metroStore(db);
    const bankBalance = await store.buyToken(playerId, at.stationId, fare, now, tokenLiveSince(now));
    if (bankBalance === null) {
      const state = await store.get(playerId);
      if (state.inside) return c.json({ error: "inside" }, 409);
      if (state.token && state.token.boughtAt > tokenLiveSince(now)) return c.json({ error: "has_token" }, 409);
      return c.json({ error: "insufficient_funds", price: fare }, 402);
    }
    return c.json({ ...(await store.get(playerId)), bankBalance, price: fare }, 201);
  });

  /** A Namo Bharat QR ticket: at an RRTS station's ticket machine (from here) or on the phone (from anywhere). */
  app.post("/qr", async (c) => {
    const body = QrBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const life = await lifeStore(db).get(playerId);
    if (!life) return c.json({ error: "no_life" }, 404);
    let from = body.data.fromStationId;
    if (!from) {
      const here = await locationStore(db).get(playerId, now);
      if (here.trip || here.place.kind !== "station") return c.json({ error: "not_at_station" }, 409);
      from = here.place.id;
    }
    if (from === body.data.toStationId) return c.json({ error: "same_station" }, 400);
    const fare = qrFare(from, body.data.toStationId, body.data.premium);
    if (fare === null) return c.json({ error: "not_rrts" }, 400);
    const store = metroStore(db);
    const qr = { from, to: body.data.toStationId, fare, premium: body.data.premium };
    const bankBalance = await store.buyQr(playerId, qr, now, tokenLiveSince(now));
    if (bankBalance === null) {
      const state = await store.get(playerId);
      if (state.qr && state.qr.boughtAt > tokenLiveSince(now)) return c.json({ error: "has_qr" }, 409);
      return c.json({ error: "insufficient_funds", price: fare }, 402);
    }
    return c.json({ ...(await store.get(playerId)), bankBalance, price: fare }, 201);
  });

  app.post("/tap-in", async (c) => {
    const body = TapInBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const at = await atStation(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    const system = body.data.system ?? defaultSystem(at.stationId);
    if (!systemsAt(at.stationId).includes(system)) return c.json({ error: "no_gates" }, 409);
    // Metro tokens open only the metro's gates; QR tickets only Namo Bharat's.
    if (body.data.media === "token" && system !== "dmrc") return c.json({ error: "token_not_rrts" }, 409);
    if (body.data.media === "qr" && system !== "rrts") return c.json({ error: "qr_not_metro" }, 409);
    const store = metroStore(db);
    const before = await store.get(playerId);
    const covers = before.qr ? (rrtsFare(before.qr.from, before.qr.to) ?? 0) : 0;
    const opened =
      body.data.media === "card"
        ? await store.tapInCard(playerId, at.stationId, CARD.minEntryBalance, now, system)
        : body.data.media === "qr"
          ? await store.tapInQr(playerId, at.stationId, tokenLiveSince(now), now, covers)
          : await store.tapInToken(playerId, at.stationId, tokenLiveSince(now), now);
    const state = await store.get(playerId);
    if (opened) return c.json({ ...state, now }, 201);
    if (state.inside) return c.json({ error: "inside" }, 409);
    if (body.data.media === "card") {
      if (!state.card) return c.json({ error: "no_card" }, 409);
      return c.json({ error: "card_low", minBalance: CARD.minEntryBalance }, 402);
    }
    if (body.data.media === "qr") {
      if (state.qr && state.qr.from === at.stationId) return c.json({ error: "qr_expired" }, 409);
      return c.json({ error: state.qr ? "qr_wrong_station" : "no_qr" }, 409);
    }
    if (state.token && state.token.stationId === at.stationId) return c.json({ error: "token_expired" }, 409);
    return c.json({ error: "no_token" }, 409);
  });

  app.post("/ride", async (c) => {
    const body = RideBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const at = await atStation(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const inClassNow = await inClass(db, playerId, now);
    if (inClassNow) return c.json(inClassNow, 409);
    const line = ncrMap.lines.find((l) => l.id === body.data.lineId);
    const hops = line ? hopsBetween(line, at.stationId, body.data.toStationId) : null;
    if (!line || !hops) return c.json({ error: "not_on_line" }, 400);
    if (!inService(line, at.stationId, gameMoment(now))) return c.json({ error: "no_service" }, 409);
    const pass = await metroStore(db).get(playerId);
    // Past the metro's gates you cannot board Namo Bharat, nor the other way round.
    if (pass.inside && pass.inside.system !== gateSystem(line.id)) return c.json({ error: "wrong_gates" }, 409);
    const premiumTicket = pass.inside?.media === "qr" && pass.inside.qrPremium === true;
    // Fog slows the trains a little; each line has its own speed.
    const minutes = metroRideMinutes(hops, now, hopMinutes(line.id));
    const trip = {
      fromStationId: at.stationId,
      toStationId: body.data.toStationId,
      departsAt: now,
      arrivesAt: arrivalTime(now, minutes),
    };
    let surcharge = 0;
    if (body.data.premium && premiumTicket && line.id === RRTS_LINE) {
      // A premium QR ticket already paid for the coach.
      if (!(await metroStore(db).ride(playerId, trip))) return c.json({ error: "in_transit" }, 409);
    } else if (body.data.premium) {
      const premium = premiumFare(line.id, at.stationId, body.data.toStationId);
      const standard = tableFare(line.id, at.stationId, body.data.toStationId);
      if (premium === null || standard === null) return c.json({ error: "no_premium" }, 400);
      surcharge = premium - standard;
      const bankBalance = await metroStore(db).ridePremium(playerId, trip, surcharge);
      if (bankBalance === null) {
        const state = await metroStore(db).get(playerId);
        if (!state.inside) return c.json({ error: "not_inside" }, 409);
        const nowHere = await locationStore(db).get(playerId, now);
        if (nowHere.trip) return c.json({ error: "in_transit" }, 409);
        return c.json({ error: "insufficient_funds", price: surcharge }, 402);
      }
    } else if (!(await metroStore(db).ride(playerId, trip))) {
      const state = await metroStore(db).get(playerId);
      return c.json({ error: state.inside ? "in_transit" : "not_inside" }, 409);
    }
    // Every station the train calls at or runs through counts toward the metro collector badges.
    const stamped = await collectionStore(db).stamp(
      playerId,
      stationsRidden(line, trip.fromStationId, trip.toStationId).map((id) => ({ kind: "place", id: `station:${id}` })),
      now,
    );
    const place = { kind: "station", id: trip.toStationId } as const;
    return c.json(
      {
        place,
        trip: {
          from: { kind: "station", id: trip.fromStationId },
          to: place,
          departsAt: trip.departsAt,
          arrivesAt: trip.arrivesAt,
          fare: surcharge,
        },
        now,
        minutes,
        premium: body.data.premium,
        surcharge,
        stamped,
      },
      201,
    );
  });

  app.post("/tap-out", async (c) => {
    const body = TapOutBody.safeParse(await c.req.json().catch(() => ({})));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const now = deps.now();
    const at = await atStation(db, playerId, now);
    if ("error" in at) return c.json({ error: at.error }, at.status);
    const store = metroStore(db);
    const state = await store.get(playerId);
    if (!state.inside) return c.json({ error: "not_inside" }, 409);
    const system = state.inside.system;
    // Out through the same system's gates you came in by, and only where it has some.
    if ((body.data.system && body.data.system !== system) || !systemsAt(at.stationId).includes(system))
      return c.json({ error: "wrong_gates" }, 409);
    if (system === "rrts") {
      const fare = rrtsFare(state.inside.stationId, at.stationId) ?? 20;
      if (state.inside.media === "card") {
        // NCMC at Namo Bharat's gates: the chart fare, no metro card discount.
        const balance = await store.tapOutCard(playerId, fare);
        if (balance === null) return c.json({ error: "card_low", due: fare }, 402);
        return c.json({ ...(await store.get(playerId)), fare, charged: fare, bankBalance: at.life.bankBalance }, 201);
      }
      const excess = Math.max(0, fare - state.inside.tokenFare);
      const bankBalance = await store.tapOutToken(playerId, excess, "qr");
      if (bankBalance === null) return c.json({ error: "insufficient_funds", price: excess }, 402);
      return c.json({ ...(await store.get(playerId)), fare, charged: excess, bankBalance }, 201);
    }
    const fare = journeyFare(network, state.inside.stationId, at.stationId);
    if (fare === null) return c.json({ error: "no_route" }, 400);
    if (state.inside.media === "card") {
      const charge = cardFare(fare, gameMoment(now).minuteOfDay);
      const balance = await store.tapOutCard(playerId, charge);
      if (balance === null) return c.json({ error: "card_low", due: charge }, 402);
      return c.json({ ...(await store.get(playerId)), fare, charged: charge, bankBalance: at.life.bankBalance }, 201);
    }
    const excess = Math.max(0, fare - state.inside.tokenFare);
    const bankBalance = await store.tapOutToken(playerId, excess);
    if (bankBalance === null) return c.json({ error: "insufficient_funds", price: excess }, 402);
    return c.json({ ...(await store.get(playerId)), fare, charged: excess, bankBalance }, 201);
  });

  return app;
}
