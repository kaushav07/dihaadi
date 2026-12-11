import { T } from "../world/tiles";
import type { Festival } from "./festivals";
import type { Season } from "./season";

/**
 * The hawkers each season and festival brings out. Each is a vendor in data/shop/catalog.json
 * (so the counter and the server already know the menu), with a cart drawn beside them and a
 * few lines.
 */
export type Stall = { vendor: string; cart: number; lines: string[] };

export const SEASON_STALLS: Record<Season, Stall> = {
  winter: {
    vendor: "Moongphali Wala",
    cart: T.cartMoongphali,
    lines: [
      "Garam garam moongphali! Haath sek lo, phir khao.",
      "Gajak Morena wali hai, asli. Chai bhi hai, adrak wali.",
      "Sweater lo, ammi ne buna hai. Nahi nahi, factory ka hai. Par pyaar se.",
    ],
  },
  spring: {
    vendor: "Gajre Wali",
    cart: T.cartPhool,
    lines: ["Mogre ka gajra lo, Basant aa gaya!", "Genda ki mala, sirf ₹50. Pooja ke liye, ya selfie ke liye."],
  },
  summer: {
    vendor: "Nimbu Pani Wala",
    cart: T.cartGola,
    lines: [
      "Thanda thanda nimbu pani! Kala namak extra.",
      "Gola kaunsa? Kala khatta best hai, zubaan kaali ho jaayegi.",
      "Dussehri aam aaye hain, Malihabad se. Meetha guarantee.",
    ],
  },
  monsoon: {
    vendor: "Pakode Wala",
    cart: T.cartBhutta,
    lines: [
      "Baarish aur pakode, isse badi khushi kya? Chai bhi le lo.",
      "Bhutta koyle pe, nimbu-namak wala. Ek aur?",
      "Chhatri ₹250. Ulti nahi hogi, guarantee. (Hawa pe depend karta hai.)",
    ],
  },
  autumn: {
    vendor: "Shakarkandi Wala",
    cart: T.cartShakarkandi,
    lines: [
      "Shakarkandi chaat, angithi pe bhuni hui! Mausam bhi badiya, chaat bhi.",
      "Kulhad chai saath mein? Gulabi thand mein jamta hai.",
    ],
  },
};

/** A festival's hawker, under a marigold stall. */
export function festivalStall(festival: Festival): Stall {
  return {
    vendor: festival.stall,
    cart: T.festivalStall,
    lines: [`${festival.name} special! Sab taaza hai, aaj ke din sale bhi.`, festival.lines[0] ?? festival.greeting],
  };
}
