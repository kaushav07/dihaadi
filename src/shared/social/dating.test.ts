import { describe, expect, it } from "vitest";
import {
  addAffection,
  afterDate,
  awkwardMoments,
  CHAT_PROMPTS,
  canGoOfficial,
  chatFor,
  DATE_SPOTS,
  DATING_START,
  dateBill,
  dateSpotById,
  FIRST_DATE_AWKWARD,
  forPronoun,
  MATCHES,
  matchById,
  meetBlocker,
  playDate,
  playerPays,
} from "./dating";

const spot = (id: string) => {
  const s = dateSpotById(id);
  if (!s) throw new Error(id);
  return s;
};

describe("dating", () => {
  it("has the five real date spots the brief names", () => {
    expect(DATE_SPOTS.map((s) => s.id)).toEqual([
      "khan-market-coffee",
      "lodhi-garden-walk",
      "bengali-market-chaat",
      "mall-movie",
      "majnu-ka-tilla-momos",
    ]);
    for (const s of DATE_SPOTS) {
      expect(dateBill(s)).toBeGreaterThan(0);
      expect(s.awkward.choices).toHaveLength(3);
    }
  });

  it("opens each way of meeting only once life shows it", () => {
    const meher = matchById("meher");
    const kabir = matchById("kabir");
    const tara = matchById("tara");
    if (!meher || !kabir || !tara) throw new Error("matches");
    const none = { hasJob: false, outings: 0, levels: {} };
    expect(meetBlocker(meher, none)).toBe("needs_friend");
    expect(meetBlocker(meher, { ...none, levels: { ritika: 2 } })).toBeNull();
    expect(meetBlocker(kabir, none)).toBe("needs_job");
    expect(meetBlocker(kabir, { ...none, hasJob: true })).toBeNull();
    expect(meetBlocker(tara, none)).toBe("needs_outing");
    expect(meetBlocker(tara, { ...none, outings: 1 })).toBeNull();
    expect(MATCHES.every((m) => m.via !== "friends" || m.introducer)).toBe(true);
  });

  it("splits the bill aadha-aadha, rounded up, or pays it all", () => {
    const chaat = spot("bengali-market-chaat");
    expect(dateBill(chaat)).toBe(480);
    expect(playerPays(chaat, "split")).toBe(240);
    expect(playerPays(chaat, "treat")).toBe(480);
  });

  it("starts the first date with the awkward 'Toh...' moment", () => {
    const s = spot("khan-market-coffee");
    expect(awkwardMoments(s, 0)).toEqual([FIRST_DATE_AWKWARD, s.awkward]);
    expect(awkwardMoments(s, 2)).toEqual([s.awkward]);
  });

  it("adds affection from the spot, the choices and a treat; a repeat spot lifts less", () => {
    const s = spot("lodhi-garden-walk");
    const talking = { ...DATING_START, optIn: true, match: "meher", status: "talking" as const, affection: 10 };
    const first = playDate(s, talking, [0, 0], "treat");
    expect(first.affection).toBe(12 + 6 + 8 + 3);
    expect(first.replies).toHaveLength(2);
    const after = afterDate(talking, s, first, "2027-1-5");
    expect(after).toMatchObject({ status: "dating", dates: 1, affection: 39, lastDate: "2027-1-5", spots: [s.id] });
    const again = playDate(s, after, [2], "split");
    expect(again.affection).toBe(6 + 2);
    expect(again.pays).toBe(Math.ceil(dateBill(s) / 2));
  });

  it("goes official only while dating with enough affection and dates", () => {
    const dating = { ...DATING_START, status: "dating" as const, affection: 80, dates: 3 };
    expect(canGoOfficial(dating)).toBe(true);
    expect(canGoOfficial({ ...dating, dates: 2 })).toBe(false);
    expect(canGoOfficial({ ...dating, affection: 60 })).toBe(false);
    expect(canGoOfficial({ ...dating, status: "official" })).toBe(false);
    expect(addAffection(dating, 50).affection).toBe(100);
    expect(addAffection(dating, -500).affection).toBe(0);
  });

  it("picks one chat a day per match, the same on every read", () => {
    expect(chatFor("meher", "2027-1-5")).toBe(chatFor("meher", "2027-1-5"));
    expect(CHAT_PROMPTS).toContain(chatFor("kabir", "2027-3-9"));
  });

  it("says their lines in their own words", () => {
    expect(forPronoun("Main dhoondhungi/dhoondhunga", "she")).toBe("Main dhoondhungi");
    expect(forPronoun("Main dhoondhungi/dhoondhunga", "he")).toBe("Main dhoondhunga");
    expect(forPronoun("No slashes here", "he")).toBe("No slashes here");
  });
});
