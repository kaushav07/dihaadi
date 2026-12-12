import { describe, expect, it } from "vitest";
import { scriptedCharacter } from "../../../shared/scripted-characters";
import {
  type ChatContext,
  conditionsNow,
  fillChatText,
  formatLikes,
  instaglam,
  lastMessageKey,
  postAuthor,
  visibleChats,
  whatsupp,
} from "./content";

const ctx: ChatContext = {
  name: "Asha",
  company: null,
  place: "Rajiv Chowk",
  atHome: false,
  balance: 12_000,
  rent: 9_000,
  home: { kind: "pg", areaName: "Noida Sector 62", rent: 9_000 },
  inHand: null,
  hour: 14,
  day: 10,
  daysInMonth: 30,
};

describe("WhatsUpp", () => {
  it("knows what holds now", () => {
    expect(conditionsNow(ctx)).toEqual(new Set(["jobless", "away", "day"]));
    const late = conditionsNow({ ...ctx, company: "Toggle", inHand: 50_000, balance: 100, hour: 23, day: 28 });
    expect(late).toEqual(new Set(["employed", "paid", "broke", "away", "night", "payWeek"]));
    expect(conditionsNow({ ...ctx, atHome: true, day: 2 }).has("monthStart")).toBe(true);
  });

  it("fills in the Life", () => {
    expect(fillChatText("{name} at {company}, rent ₹{rent}", { ...ctx, company: "Toggle" })).toBe(
      "Asha at Toggle, rent ₹9,000",
    );
  });

  it("shows the HR chat only with a Job, and the recruiter only without", () => {
    const jobless = visibleChats(whatsupp.chats, ctx).map((c) => c.id);
    expect(jobless).toContain("recruiter");
    expect(jobless).not.toContain("hr");
    const employed = visibleChats(whatsupp.chats, { ...ctx, company: "Toggle" });
    expect(employed.map((c) => c.id)).toContain("hr");
    expect(employed.find((c) => c.id === "hr")?.name).toBe("HR (Toggle)");
  });

  it("reacts to pay day and to being broke", () => {
    const mummy = (c: ChatContext) => visibleChats(whatsupp.chats, c).find((x) => x.id === "mummy");
    const plain = mummy(ctx)?.messages.map((m) => m.text) ?? [];
    const paidBroke = mummy({ ...ctx, inHand: 40_000, balance: 10 })?.messages.map((m) => m.text) ?? [];
    expect(paidBroke.length).toBeGreaterThan(plain.length);
    expect(paidBroke.some((t) => t.includes("Salary"))).toBe(true);
    expect(plain.every((t) => !t.includes("{"))).toBe(true);
  });

  it("changes the last-message key when a new message shows", () => {
    const before = visibleChats(whatsupp.chats, ctx).find((c) => c.id === "sharma-ji");
    const after = visibleChats(whatsupp.chats, { ...ctx, balance: 10 }).find((c) => c.id === "sharma-ji");
    expect(before && after && lastMessageKey(before) !== lastMessageKey(after)).toBe(true);
  });
});

describe("Instaglam", () => {
  it("posts only as Scripted Characters that exist", () => {
    for (const post of instaglam.posts)
      if (post.characterId) expect(scriptedCharacter(post.characterId), post.characterId).toBeDefined();
  });

  it("names the author with a handle", () => {
    const post = instaglam.posts.find((p) => p.id === "vikram-sunrise");
    expect(post && postAuthor(post).handle).toMatch(/^@[a-z_]+$/);
  });

  it("formats likes like the app", () => {
    expect(formatLikes(57)).toBe("57");
    expect(formatLikes(2210)).toBe("2,210");
    expect(formatLikes(18_420)).toBe("18.4k");
    expect(formatLikes(4_100_000)).toBe("4.1M");
  });
});

describe("WhatsUpp follows the real home", () => {
  it("names the Area, the home kind and the landlord", () => {
    const flat = { ...ctx, home: { kind: "2bhk-share" as const, areaName: "Indirapuram", rent: 15_000 }, rent: 15_000 };
    expect(fillChatText("{area} mein {home}, rent ₹{rent}", flat)).toBe("Indirapuram mein flat, rent ₹15,000");
    const chats = visibleChats(whatsupp.chats, flat);
    const landlord = chats.find((c) => c.id === "sharma-ji");
    expect(landlord?.name).toBe("Sharma ji (Landlord Uncle)");
    expect(JSON.stringify(chats)).not.toMatch(/\{\w+\}/);
    expect(JSON.stringify(chats)).not.toMatch(/Sector 62|\bPG\b/);
  });
});
