import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { gameToReal } from "../../shared/clock";
import { visitsInYear } from "../../shared/economy/family-visit";
import { newEconomy } from "../../shared/economy/state";
import { dateBill, dateSpotById } from "../../shared/social/dating";
import { ATTEND_POINTS, invitesAround, NO_SHOW_POINTS, OUTFIT_RENT, ordinal } from "../../shared/social/weddings";
import { cinemaTickets, friendships, playerEconomy, playerItems } from "../db/schema";
import { socialKit } from "../friends/test-kit";

const when = (d: { year: number; month: number; day: number }, hour: number) => gameToReal({ ...d, hour, minute: 0 });

async function points(k: ReturnType<typeof socialKit>, friendId: string) {
  const row = await k.db
    .select()
    .from(friendships)
    .where(and(eq(friendships.playerId, await k.playerId()), eq(friendships.friendId, friendId)))
    .get();
  return row?.points ?? 0;
}

async function economy(k: ReturnType<typeof socialKit>) {
  const row = await k.db
    .select()
    .from(playerEconomy)
    .where(eq(playerEconomy.playerId, await k.playerId()))
    .get();
  return row?.state ?? newEconomy();
}

describe("/api/economy/rishte: movie date", () => {
  it("books two side-by-side seats at the multiplex", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(friendships).values({ playerId: id, friendId: "ritika", points: 15, daily: {} });
    await k.call("POST", "/economy/rishte/dating/opt-in", { on: true });
    await k.call("POST", "/economy/rishte/dating/meet", { matchId: "meher" });
    await k.moveTo("station:nirman-vihar");
    const went = await k.call("POST", "/economy/rishte/dating/date", {
      spotId: "mall-movie",
      answers: [0, 0],
      bill: "split",
    });
    expect(went.status).toBe(201);
    const pair = (went.body.date as { seats: string[] }).seats;
    expect(pair).toHaveLength(2);
    const rows = await k.db.select().from(cinemaTickets).where(eq(cinemaTickets.playerId, id));
    expect(rows.map((r) => r.seat).sort()).toEqual([...pair].sort());
  });
});

describe("/api/economy/rishte: dating", () => {
  it("needs an opt-in and a real introduction before anyone is met", async () => {
    const k = socialKit();
    await k.withLife();
    expect((await k.call("POST", "/economy/rishte/dating/meet", { matchId: "meher" })).body).toMatchObject({
      error: "not_opted_in",
    });
    expect((await k.call("POST", "/economy/rishte/dating/opt-in", { on: true })).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/dating/meet", { matchId: "meher" })).body).toMatchObject({
      error: "needs_friend",
    });
    await k.db.insert(friendships).values({ playerId: await k.playerId(), friendId: "ritika", points: 15, daily: {} });
    const met = await k.call("POST", "/economy/rishte/dating/meet", { matchId: "meher" });
    expect(met.status).toBe(201);
    expect(met.body.met).toMatchObject({ name: "Meher" });
    const view = (await k.call("GET", "/economy/rishte")).body as {
      dating: { status: string; match: { name: string }; chat: { replies: string[] } };
    };
    expect(view.dating).toMatchObject({ status: "talking", match: { name: "Meher" } });
    expect(view.dating.chat.replies).toHaveLength(3);
  });

  it("chats once a day, dates at the real spot, splits the bill and makes it official", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    await k.db.insert(friendships).values({ playerId: id, friendId: "ritika", points: 15, daily: {} });
    await k.call("POST", "/economy/rishte/dating/opt-in", { on: true });
    await k.call("POST", "/economy/rishte/dating/meet", { matchId: "meher" });
    expect((await k.call("POST", "/economy/rishte/dating/chat", { reply: 0 })).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/dating/chat", { reply: 0 })).body).toMatchObject({
      error: "chatted_today",
    });
    const coffee = dateSpotById("khan-market-coffee");
    if (!coffee) throw new Error("no spot");
    const date = { spotId: coffee.id, answers: [0, 0], bill: "split" };
    expect((await k.call("POST", "/economy/rishte/dating/date", date)).body).toMatchObject({ error: "wrong_place" });
    await k.moveTo("station:khan-market");
    const before = await k.balance();
    const went = await k.call("POST", "/economy/rishte/dating/date", date);
    expect(went.status).toBe(201);
    expect(await k.balance()).toBe(before - Math.ceil(dateBill(coffee) / 2));
    expect((went.body.date as { replies: string[] }).replies).toHaveLength(2);
    expect((await economy(k)).rishte.dating).toMatchObject({ status: "dating", dates: 1 });
    expect((await k.call("POST", "/economy/rishte/dating/date", date)).body).toMatchObject({ error: "dated_today" });
    expect((await k.call("POST", "/economy/rishte/dating/official")).body).toMatchObject({ error: "not_yet" });
    // Fast-forward: a few more dates and lots of affection.
    const state = await economy(k);
    await k.db
      .update(playerEconomy)
      .set({
        state: { ...state, rishte: { ...state.rishte, dating: { ...state.rishte.dating, affection: 90, dates: 3 } } },
      })
      .where(eq(playerEconomy.playerId, id));
    const official = await k.call("POST", "/economy/rishte/dating/official");
    expect(official.status).toBe(201);
    const news = (official.body.family as { news: { dating: string } }).news;
    expect(news.dating).toBe("official");
  });

  it("opting out ends it kindly", async () => {
    const k = socialKit();
    await k.withLife();
    await k.call("POST", "/economy/rishte/dating/opt-in", { on: true });
    await k.call("POST", "/economy/rishte/dating/opt-in", { on: false });
    expect((await economy(k)).rishte.dating).toMatchObject({ optIn: false, status: "single", match: null });
  });
});

describe("/api/economy/rishte: weddings", () => {
  async function weddingKit() {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    for (const f of ["bunty", "ritika", "sameer", "ramesh"])
      await k.db.insert(friendships).values({ playerId: id, friendId: f, points: 20, daily: {} });
    const inv = invitesAround(id, { year: 2028, month: 1, day: 1 }).find(
      (i) => i.host !== "cousin" && i.date.year === 2028,
    );
    if (!inv) throw new Error("no friend wedding this season");
    return { k, id, inv };
  }

  it("goes to a friend's wedding: RSVP, rented outfit, shagun, the night at the venue", async () => {
    const { k, inv } = await weddingKit();
    k.clock.now = when({ ...inv.date, day: inv.date.day - 3 }, 12);
    const list = (await k.call("GET", "/economy/rishte")).body.weddings as { id: string }[];
    expect(list.map((w) => w.id)).toContain(inv.id);
    expect((await k.call("POST", "/economy/rishte/wedding/rsvp", { inviteId: inv.id, going: true })).status).toBe(201);
    // The first economy read already paid Mummy-Papa's send-off, so count from here.
    const start = await k.balance();
    expect(
      (await k.call("POST", "/economy/rishte/wedding/outfit", { inviteId: inv.id, mode: "own" })).body,
    ).toMatchObject({ error: "no_wedding_wear" });
    expect((await k.call("POST", "/economy/rishte/wedding/outfit", { inviteId: inv.id, mode: "rent" })).status).toBe(
      201,
    );
    expect((await k.call("POST", "/economy/rishte/wedding/shagun", { inviteId: inv.id, amount: 1_000 })).status).toBe(
      409,
    );
    expect((await k.call("POST", "/economy/rishte/wedding/shagun", { inviteId: inv.id, amount: 1_100 })).status).toBe(
      201,
    );
    expect(await k.balance()).toBe(start - OUTFIT_RENT - 1_100 - 20);
    const attend = { inviteId: inv.id, taps: [0, 500, 1000, 1500], answer: 1 };
    expect((await k.call("POST", "/economy/rishte/wedding/attend", attend)).body).toMatchObject({
      error: "not_tonight",
    });
    k.clock.now = when(inv.date, 20);
    expect((await k.call("POST", "/economy/rishte/wedding/attend", attend)).body).toMatchObject({
      error: "wrong_place",
    });
    await k.moveTo(inv.venue.place);
    const before = await points(k, inv.host);
    const night = await k.call("POST", "/economy/rishte/wedding/attend", attend);
    expect(night.status).toBe(201);
    expect((night.body.night as { hits: number; photos: string[] }).hits).toBe(4);
    expect(await points(k, inv.host)).toBe(before + ATTEND_POINTS);
    expect((await economy(k)).milestones.weddings).toBe(1);
    expect((await k.call("POST", "/economy/rishte/wedding/attend", attend)).body).toMatchObject({
      error: "already_attended",
    });
  });

  it("costs Friendship for a no-show, once", async () => {
    const { k, inv } = await weddingKit();
    k.clock.now = when({ ...inv.date, day: inv.date.day - 2 }, 12);
    await k.call("POST", "/economy/rishte/wedding/rsvp", { inviteId: inv.id, going: true });
    k.clock.now = when({ ...inv.date, day: inv.date.day + 1 }, 12);
    const before = await points(k, inv.host);
    const settled = await k.call("POST", "/economy/rishte/wedding/settle");
    expect(settled.status).toBe(201);
    expect(await points(k, inv.host)).toBe(before - NO_SHOW_POINTS);
    expect((await k.call("POST", "/economy/rishte/wedding/settle")).body).toMatchObject({ error: "nothing_owed" });
  });
});

describe("/api/economy/rishte: family visit", () => {
  it("is announced in the calls, then pickup, sights, a meal and Mummy's gifts", async () => {
    const k = socialKit();
    await k.withLife();
    const id = await k.playerId();
    const started = { year: 2027, month: 4, day: 8 };
    const visit = [...visitsInYear(id, 2027), ...visitsInYear(id, 2028)].find(
      (v) => ordinal(v.announced) >= ordinal(started),
    );
    if (!visit) throw new Error("no visit");
    k.clock.now = when(visit.announced, 12);
    const view = (await k.call("GET", "/economy")).body as { family: { news: { visitLine: string | null } } };
    expect(view.family.news.visitLine).toContain(visit.arrival.name);
    // Clean the room at home, then pick them up on the day.
    await k.moveTo("home");
    expect((await k.call("POST", "/economy/rishte/visit/clean")).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/visit/pickup")).body).toMatchObject({ error: "not_today" });
    k.clock.now = when(visit.from, 10);
    await k.moveTo(visit.arrival.place);
    expect((await k.call("POST", "/economy/rishte/visit/pickup")).status).toBe(201);
    await k.moveTo("station:akshardham");
    expect((await k.call("POST", "/economy/rishte/visit/show", { sightId: "akshardham" })).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/visit/show", { sightId: "red-fort" })).body).toMatchObject({
      error: "wrong_place",
    });
    await k.moveTo("hub:connaught-place");
    expect((await k.call("POST", "/economy/rishte/visit/show", { sightId: "bangla-sahib" })).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/visit/meal")).status).toBe(201);
    expect((await k.call("POST", "/economy/rishte/visit/farewell")).body).toMatchObject({ error: "too_soon" });
    k.clock.now = when(visit.to, 10);
    const before = await k.balance();
    const bye = await k.call("POST", "/economy/rishte/visit/farewell");
    expect(bye.status).toBe(201);
    const farewell = bye.body.farewell as { money: number; happiness: number };
    expect(farewell.happiness).toBe(20 + 20 + 24 + 15);
    expect(await k.balance()).toBe(before + farewell.money);
    const bag = await k.db.select().from(playerItems).where(eq(playerItems.playerId, id)).all();
    expect(bag.map((b) => b.itemId).sort()).toEqual(["ghar-ka-achaar", "mummy-ke-ladoo", "mummy-ke-ladoo"]);
    expect((await economy(k)).milestones.visits).toBe(1);
    expect((await k.call("POST", "/economy/rishte/visit/farewell")).body).toMatchObject({ error: "visit_over" });
  });
});
