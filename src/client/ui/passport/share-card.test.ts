import { describe, expect, it } from "vitest";
import type { ShareCard } from "../../../shared/passport/card";
import { cardFileName, cardStats, cardSubtitle, wrapText } from "./share-card";

const card: ShareCard = {
  name: "Asha Verma",
  area: "Laxmi Nagar",
  jobTitle: "Software Engineer",
  daysInDelhi: 42,
  salaryBand: "₹10-15 LPA",
  placesVisited: 17,
  stamps: 6,
  totalStamps: 52,
  topStamps: [{ name: "India Gate", art: 744 }],
  favouriteFood: "Rabri paratha, Paranthe Wali Gali, Chandni Chowk",
};

describe("share card layout", () => {
  it("shows days, band, places and stamps", () => {
    expect(cardStats(card)).toEqual([
      { label: "Dilli mein", value: "42 din" },
      { label: "Salary band", value: "₹10-15 LPA" },
      { label: "Jagah ghoome", value: "17" },
      { label: "Passport stamps", value: "6/52" },
    ]);
    expect(cardSubtitle(card)).toBe("Laxmi Nagar · Software Engineer");
    expect(cardSubtitle({ ...card, jobTitle: null })).toBe("Laxmi Nagar · Naukri ki talaash mein");
  });

  it("names the file after the Player", () => {
    expect(cardFileName(card)).toBe("my-dilli-life-asha-verma.png");
    expect(cardFileName({ ...card, name: "🙂" })).toBe("my-dilli-life.png");
  });

  it("wraps text to the width and cuts the last line", () => {
    const measure = (s: string) => s.length * 10;
    expect(wrapText(measure, "Rabri paratha at the gali", 100, 2)).toEqual(["Rabri", "paratha a…"]);
    expect(wrapText(measure, "short", 100)).toEqual(["short"]);
    expect(wrapText(measure, "averyveryverylongword", 100, 1)).toEqual(["averyveryverylongword"]);
  });
});
