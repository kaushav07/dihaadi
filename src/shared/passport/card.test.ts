import { describe, expect, it } from "vitest";
import { gameToReal } from "../clock";
import { daysInDelhi, salaryBand, shareCard } from "./card";
import { STAMPS } from "./stamps";

const start = gameToReal({ year: 2027, month: 4, day: 1, hour: 9, minute: 0 });

describe("share card", () => {
  it("shows a salary band, never the salary", () => {
    expect(salaryBand(null)).toBe("Naukri ki talaash mein");
    expect(salaryBand(250_000)).toBe("₹3 LPA se kam");
    expect(salaryBand(600_000)).toBe("₹6-10 LPA");
    expect(salaryBand(1_240_000)).toBe("₹10-15 LPA");
    expect(salaryBand(9_000_000)).toBe("₹40 LPA+");
  });

  it("counts game days in Delhi", () => {
    expect(daysInDelhi(start, start)).toBe(0);
    expect(daysInDelhi(start, gameToReal({ year: 2027, month: 4, day: 11, hour: 9, minute: 0 }))).toBe(10);
    expect(daysInDelhi(start, gameToReal({ year: 2027, month: 5, day: 1, hour: 9, minute: 0 }))).toBe(30);
  });

  it("carries only what is safe to share", () => {
    const card = shareCard({
      name: "Asha",
      area: "Laxmi Nagar",
      job: { title: "Software Engineer", ctc: 1_240_000 },
      startedAt: start,
      now: gameToReal({ year: 2027, month: 4, day: 21, hour: 9, minute: 0 }),
      placesVisited: 14,
      passport: { "food:parathe": 5, "food:kebab": 7, "landmark:india-gate": 9, "metro:first-ride": 1 },
    });
    expect(card).toEqual({
      name: "Asha",
      area: "Laxmi Nagar",
      jobTitle: "Software Engineer",
      daysInDelhi: 20,
      salaryBand: "₹10-15 LPA",
      placesVisited: 14,
      stamps: 4,
      totalStamps: STAMPS.length,
      topStamps: [
        { name: "India Gate", art: 744 },
        { name: "Seekh kebab", art: 741 },
        { name: "Rabri paratha", art: 742 },
      ],
      favouriteFood: "Seekh kebab, Bademiya, Delhi Gate",
    });
    const text = JSON.stringify(card);
    expect(text).not.toMatch(/1240000|1,240,000|@|balance|email/i);
  });

  it("works with no job and no stamps", () => {
    const card = shareCard({
      name: "Ravi",
      area: "Saket",
      job: null,
      startedAt: start,
      now: start,
      placesVisited: 1,
      passport: {},
    });
    expect(card).toMatchObject({
      jobTitle: null,
      salaryBand: "Naukri ki talaash mein",
      topStamps: [],
      favouriteFood: null,
    });
  });
});
