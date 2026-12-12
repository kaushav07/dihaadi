import { describe, expect, it } from "vitest";
import {
  DECLINE_POINTS,
  DHOL_BEAT_MS,
  dholHits,
  INVITE_LEAD_DAYS,
  invitesAround,
  invitesOn,
  isWeddingDay,
  NO_SHOW_POINTS,
  ordinal,
  playNight,
  RSVP_START,
  skipCost,
  VENUES,
  weddingPhase,
} from "./weddings";

const all = { bunty: 1, ritika: 1, sameer: 1, ramesh: 1 };

describe("weddings", () => {
  it("is wedding season Nov-Feb and on the muhurat days", () => {
    expect(isWeddingDay({ year: 2027, month: 11, day: 3 })).toBe(true);
    expect(isWeddingDay({ year: 2028, month: 2, day: 20 })).toBe(true);
    expect(isWeddingDay({ year: 2027, month: 7, day: 12 })).toBe(false);
    expect(isWeddingDay({ year: 2027, month: 4, day: 28 })).toBe(true);
  });

  it("puts every wedding in season, at a Chhatarpur farmhouse or a Rajouri banquet hall", () => {
    for (const p of ["p1", "p2", "p3", "p4"]) {
      const invites = invitesAround(p, { year: 2028, month: 1, day: 1 });
      expect(invites.length).toBeGreaterThanOrEqual(3);
      for (const i of invites) {
        expect(isWeddingDay(i.date)).toBe(true);
        expect(VENUES).toContain(i.venue);
        expect(i.card).toContain(i.venue.area);
      }
      expect(invites.some((i) => i.host === "cousin")).toBe(true);
    }
  });

  it("shows an invite from two weeks before to a week after, from known hosts only", () => {
    const [cousin] = invitesAround("p1", { year: 2027, month: 12, day: 1 }).filter(
      (i) => i.host === "cousin" && i.date.year === 2027,
    );
    if (!cousin) throw new Error("no cousin wedding");
    const at = (days: number) => {
      const d = new Date((ordinal(cousin.date) + days) * 86_400_000);
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    };
    const ids = (days: number, levels = {}) => invitesOn("p1", at(days), levels).map((i) => i.id);
    expect(ids(-INVITE_LEAD_DAYS - 1)).not.toContain(cousin.id);
    expect(ids(-INVITE_LEAD_DAYS)).toContain(cousin.id);
    expect(ids(7)).toContain(cousin.id);
    expect(ids(8)).not.toContain(cousin.id);
    // A friend's wedding needs the friend to know you.
    const friendly = invitesAround("p1", at(0)).find((i) => i.host !== "cousin");
    if (friendly) {
      const d = friendly.date;
      expect(invitesOn("p1", d, {}).map((i) => i.id)).not.toContain(friendly.id);
      expect(invitesOn("p1", d, all).map((i) => i.id)).toContain(friendly.id);
    }
  });

  it("tells the night apart from before and after", () => {
    const [i] = invitesAround("p1", { year: 2028, month: 1, day: 1 });
    if (!i) throw new Error("none");
    expect(weddingPhase(i, i.date)).toBe("tonight");
    expect(weddingPhase(i, { ...i.date, day: i.date.day - 1 })).toBe("upcoming");
    expect(weddingPhase(i, { ...i.date, day: i.date.day + 1 })).toBe("over");
  });

  it("charges a skipped friend's wedding once it is over, more for a no-show than a no", () => {
    const friendly = invitesAround("p2", { year: 2028, month: 1, day: 1 }).find((i) => i.host !== "cousin");
    if (!friendly) throw new Error("no friend wedding");
    const after = { ...friendly.date, day: friendly.date.day + 1 };
    expect(skipCost(friendly, undefined, friendly.date)).toBeNull();
    expect(skipCost(friendly, undefined, after)).toBe(DECLINE_POINTS);
    expect(skipCost(friendly, { ...RSVP_START, going: true }, after)).toBe(NO_SHOW_POINTS);
    expect(skipCost(friendly, { ...RSVP_START, going: true, attended: true }, after)).toBeNull();
    expect(skipCost(friendly, { ...RSVP_START, settled: true }, after)).toBeNull();
    const cousin = invitesAround("p2", { year: 2028, month: 1, day: 1 }).find((i) => i.host === "cousin");
    if (cousin) expect(skipCost(cousin, undefined, { ...cousin.date, day: cousin.date.day + 1 })).toBeNull();
  });

  it("scores dhol taps on the beat, each beat once", () => {
    expect(dholHits([0, DHOL_BEAT_MS, DHOL_BEAT_MS * 2 + 100, DHOL_BEAT_MS * 3 + 300])).toBe(3);
    expect(dholHits([0, 10, 20])).toBe(1);
    expect(dholHits([-500, 99_999])).toBe(0);
  });

  it("makes the night lift the mood, fill the belly and tire you out", () => {
    const [i] = invitesAround("p1", { year: 2028, month: 1, day: 1 });
    if (!i) throw new Error("none");
    const taps = Array.from({ length: 16 }, (_, n) => n * DHOL_BEAT_MS);
    const dressed = playNight(i, { ...RSVP_START, going: true, outfit: "rented", shagun: 1100 }, taps, 0);
    const scruffy = playNight(i, { ...RSVP_START, going: true }, [], 0);
    expect(dressed.hits).toBe(16);
    expect(dressed.mood).toBeGreaterThan(scruffy.mood);
    expect(dressed.bhookh).toBeGreaterThan(0);
    expect(dressed.energy).toBeLessThan(0);
    expect(dressed.photos).toHaveLength(3);
    expect(dressed.shagunLine).toContain("₹1,100");
  });
});
