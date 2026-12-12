import { describe, expect, it } from "vitest";
import { friendInbox } from "./inbox";
import { LOAN_ASK, LOAN_RETURN } from "./loan";
import { planById, SKIP_MESSAGE, SKIP_REPLY } from "./plans";

describe("friend messages", () => {
  it("says hello from every friend, and more once you know them", () => {
    const quiet = friendInbox({ points: {}, plans: [], loan: null, dayKey: "2027-4-8" });
    expect(quiet.map((t) => t.messages.length)).toEqual([1, 1, 1, 1]);
    const known = friendInbox({ points: { ritika: 20 }, plans: [], loan: null, dayKey: "2027-4-8" });
    expect(known.find((t) => t.friendId === "ritika")?.messages).toHaveLength(2);
    expect(known.find((t) => t.friendId === "ritika")?.status).toContain("Dost");
  });

  it("sends plan invites and the loan saga", () => {
    const plan = planById("cp-momos@2027-4-10");
    if (!plan) throw new Error("no plan");
    const [bunty] = friendInbox({
      points: { bunty: 16 },
      plans: [{ ...plan, status: "done" }],
      loan: { status: "returned", reminders: 3, lentAt: 0 },
      dayKey: "2027-4-8",
    });
    const texts = bunty?.messages.map((m) => m.text) ?? [];
    expect(texts).toContain(plan.ask);
    expect(texts).toContain(plan.arrive);
    expect(texts).toContain(LOAN_ASK);
    expect(texts.at(-1)).toBe(LOAN_RETURN);
    expect(texts.filter((t) => t === "Bhai woh ₹500?")).toHaveLength(3);
  });

  it("answers a skipped plan with a sorry, and the friend lets it go", () => {
    const plan = planById("cp-momos@2027-4-10");
    if (!plan) throw new Error("no plan");
    const [bunty] = friendInbox({
      points: { bunty: 6 },
      plans: [{ ...plan, status: "skipped" }],
      loan: null,
      dayKey: "2027-4-8",
    });
    const texts = bunty?.messages.map((m) => m.text) ?? [];
    expect(texts).toContain(SKIP_MESSAGE);
    expect(texts).toContain(SKIP_REPLY.none);
    expect(texts).not.toContain(plan.arrive);
  });
});
