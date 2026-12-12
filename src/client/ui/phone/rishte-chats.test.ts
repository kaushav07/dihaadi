import { describe, expect, it } from "vitest";
import type { RishteView } from "../../net/rishte";
import { rishteChats } from "./rishte-chats";

const wedding = (rsvp: unknown) => ({
  id: "w:2027-winter:1",
  from: "Ritika",
  card: "💌 Karan weds Neha",
  date: { year: 2028, month: 1, day: 12 },
  venue: { area: "Chhatarpur" },
  rsvp,
});

const view = (weddings: unknown[], match: unknown = null) =>
  ({
    weddings,
    dating: { match, chat: match ? { line: "Lunch mein kya khaya?" } : null, status: "talking" },
  }) as unknown as RishteView;

describe("rishteChats", () => {
  it("brings each invite to WhatsUpp as the card, then the Player's answer", () => {
    const [open] = rishteChats(view([wedding(null)]));
    expect(open?.messages[0]?.text).toContain("Karan weds Neha");
    expect(open?.status).toContain("Chhatarpur");
    const [going] = rishteChats(view([wedding({ going: true, settled: false })]));
    expect(going?.messages.map((m) => m.from)).toEqual(["them", "me", "them"]);
    const [no] = rishteChats(view([wedding({ going: false, settled: true })]));
    expect(no?.messages[1]?.text).toMatch(/nahi ho payega/);
  });

  it("puts the person they are seeing first", () => {
    const chats = rishteChats(view([wedding(null)], { id: "meher", name: "Meher", emoji: "👩🏽", hello: "Hi!" }));
    expect(chats[0]?.name).toBe("Meher");
    expect(chats[0]?.messages.map((m) => m.text)).toEqual(["Hi!", "Lunch mein kya khaya?"]);
    expect(rishteChats(null)).toEqual([]);
  });
});
