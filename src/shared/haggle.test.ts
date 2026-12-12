import { describe, expect, it } from "vitest";
import {
  canHaggle,
  HAGGLE_MAX_MOVES,
  type HaggleMove,
  type HaggleState,
  haggleMood,
  haggleResult,
  haggleSeed,
  haggleSetup,
  haggleStep,
  nicePrice,
  offerChoices,
  offerRange,
  replayHaggle,
  startHaggle,
} from "./haggle";

const SEEDS = Array.from({ length: 60 }, (_, i) =>
  haggleSeed("vendor:Export Surplus Wala", "export-tee", `2026-1-${i}`),
);
const offer = (amount: number): HaggleMove => ({ kind: "offer", amount });

describe("haggle setup", () => {
  it("quotes well over the going rate and will settle under it", () => {
    for (const seed of SEEDS) {
      const s = haggleSetup(150, seed);
      expect(s.quote).toBeGreaterThanOrEqual(240);
      expect(s.quote).toBeLessThanOrEqual(330);
      expect(s.floor).toBeLessThan(150);
      expect(s.floor).toBeGreaterThanOrEqual(105);
      expect(s.patience).toBeGreaterThanOrEqual(3);
      expect(s.patience).toBeLessThanOrEqual(5);
    }
  });

  it("is the same for the same seed and differs between seeds", () => {
    expect(haggleSetup(150, "a")).toEqual(haggleSetup(150, "a"));
    expect(new Set(SEEDS.map((s) => haggleSetup(150, s).quote)).size).toBeGreaterThan(3);
  });

  it("speaks in round hawker prices", () => {
    expect(nicePrice(123)).toBe(125);
    expect(nicePrice(347)).toBe(350);
    expect(nicePrice(14_480)).toBe(14_500);
    expect(nicePrice(1)).toBe(5);
  });

  it("opens with his quote, in Hinglish", () => {
    const h = startHaggle(150, SEEDS[0] as string);
    expect(h.status).toBe("open");
    expect(h.ask).toBe(h.setup.quote);
    expect(h.line).toContain(`₹${h.setup.quote}`);
  });
});

describe("haggleStep", () => {
  it("comes down after a fair counter, never under his floor", () => {
    for (const seed of SEEDS) {
      const h = haggleStep(startHaggle(150, seed), offer(100));
      if (h.status === "deal") expect(h.price).toBeGreaterThanOrEqual(h.setup.floor);
      else {
        expect(h.ask).toBeLessThan(h.setup.quote);
        expect(h.ask).toBeGreaterThanOrEqual(h.setup.floor);
      }
    }
  });

  it("takes offence at a lowball: 'Itne mein toh ghar ka bhi nahi milta'", () => {
    const lines = new Set(SEEDS.map((s) => haggleStep(startHaggle(150, s), offer(20)).line));
    expect([...lines].some((l) => l.includes("ghar ka bhi nahi milta"))).toBe(true);
    const h = haggleStep(startHaggle(150, SEEDS[0] as string), offer(20));
    expect(h.patience).toBe(h.setup.patience - 2);
    expect(h.ask).toBe(h.setup.quote);
  });

  it("runs out of patience", () => {
    let h = startHaggle(150, SEEDS[1] as string);
    for (let n = 0; n < 5 && h.status === "open"; n++) h = haggleStep(h, offer(20));
    expect(h.status).toBe("gone");
    expect(haggleResult(h)).toBeNull();
  });

  it("sells at his ask when the Player accepts or offers more", () => {
    const h = startHaggle(150, SEEDS[2] as string);
    expect(haggleStep(h, { kind: "accept" })).toMatchObject({ status: "deal", price: h.setup.quote });
    expect(haggleStep(h, offer(h.ask + 50))).toMatchObject({ status: "deal", price: h.ask });
  });

  it("calls the Player back after walking off from a fair offer, sometimes", () => {
    const after = SEEDS.map((s) => {
      let h = startHaggle(150, s);
      h = haggleStep(h, offer(h.setup.floor));
      return h.status === "open" ? haggleStep(h, { kind: "walk" }) : null;
    }).filter((h): h is HaggleState => h !== null);
    const back = after.filter((h) => h.status === "callback");
    expect(back.length).toBeGreaterThan(0);
    expect(after.some((h) => h.status === "gone")).toBe(true);
    for (const h of back) {
      expect(h.ask).toBeGreaterThanOrEqual(h.setup.floor);
      expect(h.line).toMatch(/suniye|Wapas|Ruko/);
      const deal = haggleStep(h, { kind: "accept" });
      expect(deal).toMatchObject({ status: "deal", price: h.ask });
      expect(haggleStep(h, { kind: "walk" }).status).toBe("gone");
    }
  });

  it("never calls back after a silly offer", () => {
    for (const seed of SEEDS) {
      const h = haggleStep(startHaggle(150, seed), { kind: "walk" });
      expect(h.status).toBe("gone");
    }
  });

  it("ignores nonsense: fractional or zero offers, moves after the end", () => {
    const h = startHaggle(150, SEEDS[3] as string);
    expect(haggleStep(h, offer(0))).toBe(h);
    expect(haggleStep(h, offer(99.5))).toBe(h);
    const done = haggleStep(h, { kind: "accept" });
    expect(haggleStep(done, offer(10))).toBe(done);
  });
});

describe("replayHaggle", () => {
  it("ends at the same price every time for the same moves", () => {
    const moves: HaggleMove[] = [offer(90), offer(110), offer(125), { kind: "accept" }];
    for (const seed of SEEDS.slice(0, 10))
      expect(replayHaggle(150, seed, moves)).toEqual(replayHaggle(150, seed, moves));
  });

  it("lets a patient haggler beat the going rate", () => {
    // Creep up from a fair low offer; somewhere he gives in.
    const results = SEEDS.map((seed) => {
      let h = startHaggle(150, seed);
      for (let n = 0; n < HAGGLE_MAX_MOVES && h.status === "open"; n++) {
        const next = Math.min(h.ask, (h.offer ?? h.setup.floor - 10) + 5);
        h = haggleStep(h, offer(next));
      }
      return haggleResult(h);
    });
    const wins = results.filter((r) => r?.good);
    expect(wins.length).toBeGreaterThan(SEEDS.length / 2);
    for (const r of wins) expect(r?.saved).toBeGreaterThan(0);
  });
});

describe("choices", () => {
  it("offers quick counters under his ask and above the last offer", () => {
    const h = startHaggle(150, SEEDS[4] as string);
    const choices = offerChoices(h);
    expect(choices.length).toBeGreaterThanOrEqual(3);
    for (const c of choices) expect(c).toBeLessThan(h.ask);
    const later = haggleStep(h, offer(choices[1] as number));
    if (later.status === "open") for (const c of offerChoices(later)) expect(c).toBeGreaterThan(choices[1] as number);
  });

  it("gives the slider a sensible range", () => {
    const h = startHaggle(14_500, "lehenga");
    const r = offerRange(h);
    expect(r.step).toBe(50);
    expect(r.min).toBeLessThan(r.max);
    expect(r.max).toBeLessThan(h.ask);
  });
});

describe("results and rules", () => {
  it("counts bachat against his first quote and lifts the mood for a good deal", () => {
    const h = startHaggle(150, SEEDS[5] as string);
    const at = (price: number) => haggleResult({ ...h, status: "deal", price });
    expect(at(120)).toMatchObject({ saved: h.setup.quote - 120, good: true, great: true });
    expect(haggleMood(at(120) ?? fail())).toBe(4);
    expect(haggleMood(at(150) ?? fail())).toBe(2);
    expect(haggleMood(at(200) ?? fail())).toBe(0);
  });

  it("haggles only over goods at street-market stalls", () => {
    expect(canHaggle("vendor:Export Surplus Wala", { kind: "goods" })).toBe(true);
    expect(canHaggle("vendor:Momo Wala", { kind: "food" })).toBe(false);
    expect(canHaggle("mall:select-citywalk/Zara", { kind: "goods" })).toBe(false);
    expect(canHaggle("outlet:Decathlon", { kind: "goods" })).toBe(false);
    expect(canHaggle("street:kirana", { kind: "goods" })).toBe(false);
  });
});

function fail(): never {
  throw new Error("expected a deal");
}
