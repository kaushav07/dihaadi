import { describe, expect, it } from "vitest";
import { followers, hearts } from "./Jugaad";
import { prepWord } from "./Taiyari";
import { gainLine, pct } from "./Ugao";

describe("Ugao", () => {
  it("shows returns with a sign", () => {
    expect(pct(0.124)).toBe("+12.4%");
    expect(pct(-0.031)).toBe("−3.1%");
    expect(gainLine(11_000, 10_000)).toBe("+₹1,000 (+10%)");
    expect(gainLine(9_500, 10_000)).toBe("−₹500 (−5%)");
    expect(gainLine(0, 0)).toBe("+₹0 (+0%)");
  });
});

describe("Jugaad", () => {
  it("writes follower counts the Instaglam way", () => {
    expect(followers(950)).toBe("950");
    expect(followers(12_340)).toBe("12.3k");
    expect(followers(1_00_000)).toBe("1L");
    expect(followers(2_45_000)).toBe("2.45L");
  });

  it("draws a parent's satisfaction as five hearts", () => {
    expect(hearts(3)).toBe("♥♥♥♡♡");
  });
});

describe("Taiyari", () => {
  it("puts the prep score in words", () => {
    expect(prepWord(10)).toBe("Just started");
    expect(prepWord(90)).toBe("Serious contender");
    expect(prepWord(99)).toBe("Topper material");
  });
});
