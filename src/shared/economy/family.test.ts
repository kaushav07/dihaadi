import { describe, expect, it } from "vitest";
import { addGameMinutes, gameToReal } from "../clock";
import {
  addMood,
  answerCall,
  CALL_CHANCE,
  callBack,
  callOn,
  FAMILY_START,
  familyCallLine,
  familyCallReplies,
  MOOD_REST,
  missCall,
  missedCallText,
  moodAt,
  REPLIES,
  ringingAt,
  sendHomeMood,
} from "./family";

const NOW = gameToReal({ year: 2027, month: 3, day: 5, hour: 10, minute: 0 });

describe("mood", () => {
  it("rests at 60 and drifts back after a lift", () => {
    expect(moodAt(null, NOW)).toBe(MOOD_REST);
    const lifted = addMood(null, 10, NOW);
    expect(lifted.value).toBe(70);
    expect(moodAt(lifted, addGameMinutes(NOW, 1440))).toBe(67);
    expect(moodAt(lifted, addGameMinutes(NOW, 1440 * 10))).toBe(60);
  });
});

describe("family calls", () => {
  it("ring some evenings, the same for the same Player and day", () => {
    let calls = 0;
    for (let d = 1; d <= 28; d++) {
      const call = callOn("p1", { year: 2027, month: 3, day: d });
      if (!call) continue;
      calls++;
      expect(call.from).toBeGreaterThanOrEqual(19);
      expect(call.to).toBeLessThanOrEqual(23);
      expect(call.line.length).toBeGreaterThan(5);
    }
    expect(calls).toBeGreaterThan(28 * CALL_CHANCE * 0.4);
    expect(calls).toBeLessThan(28);
  });

  it("is ringing only during its window", () => {
    for (let d = 1; d <= 28; d++) {
      const call = callOn("p1", { year: 2027, month: 3, day: d });
      if (!call) continue;
      const at = gameToReal({ year: 2027, month: 3, day: d, hour: call.from, minute: 5 });
      expect(ringingAt("p1", at)?.id).toBe(call.id);
      expect(ringingAt("p1", gameToReal({ year: 2027, month: 3, day: d, hour: 9, minute: 0 }))).toBeNull();
      return;
    }
  });

  it("picking up lifts the mood; a call counts once", () => {
    const first = answerCall(FAMILY_START, "2027-03-05", 6);
    expect(first.mood).toBe(6);
    expect(answerCall(first.state, "2027-03-05", 6).mood).toBe(0);
  });

  it("missing a couple is fine; three in a row dips gently", () => {
    let state = FAMILY_START;
    const moods = [];
    for (const id of ["a", "b", "c", "d"]) {
      const r = missCall(state, id);
      state = r.state;
      moods.push(r.mood);
    }
    expect(moods).toEqual([0, 0, -2, -2]);
    expect(missedCallText("Mummy", 3)).toContain("❤️");
    const back = callBack(state);
    expect(back.state.missedStreak).toBe(0);
    expect(back.mood).toBeGreaterThan(0);
  });

  it("sending money home feels good, more for more", () => {
    expect(sendHomeMood(5_000)).toBeGreaterThan(sendHomeMood(1_000));
  });
});

describe("family news on a call", () => {
  const calls = Array.from({ length: 28 }, (_, i) => callOn("p1", { year: 2027, month: 3, day: i + 1 })).filter(
    (c) => c !== null,
  );

  it("keeps the usual line when there is no news", () => {
    for (const c of calls) {
      expect(familyCallLine(c, null)).toBe(c.line);
      expect(familyCallLine(c, { dating: "single", visitLine: null })).toBe(c.line);
    }
  });

  it("asks 'koi hai kya?' on some calls while the Player is seeing someone", () => {
    const lines = calls.map((c) => familyCallLine(c, { dating: "dating", visitLine: null }));
    expect(lines.some((l) => l.includes("koi hai kya"))).toBe(true);
    expect(lines.some((l, i) => l === calls[i]?.line)).toBe(true);
    const official = calls.map((c) => familyCallLine(c, { dating: "official", visitLine: null }));
    expect(official.some((l) => /milwaoge|saath khaate/.test(l))).toBe(true);
  });

  it("always announces a planned visit", () => {
    for (const c of calls)
      expect(familyCallLine(c, { dating: "dating", visitLine: "Hum aa rahe hain!" })).toBe("Hum aa rahe hain!");
  });
});

describe("replies on a call", () => {
  const call = (caller: "Mummy" | "Papa", line: string) => ({ id: "2026-12-12", caller, line, from: 19, to: 21 });

  it("answers Papa's FD and SIP advice about money, not about food", () => {
    const replies = familyCallReplies(
      call("Papa", "FD karwa lena kuch, SIP bhi. Main bhi seekh raha hoon YouTube se."),
      null,
    );
    expect(replies.map((r) => r.text)).toContain("Haan Papa, SIP shuru kar di hai!");
    expect(replies.some((r) => r.text.includes("kha liya"))).toBe(false);
  });

  it("answers a planned visit and a question about someone special in kind", () => {
    const c = call("Mummy", "Beta, khaana khaya?");
    const visit = familyCallReplies(c, { dating: "single", visitLine: "Hum aa rahe hain!" });
    expect(visit[0]?.text).toContain("station lene");
    // Find a call id where the dating question is asked instead of the usual line.
    for (let d = 1; d <= 28; d++) {
      const asked = { ...c, id: `2026-12-${String(d).padStart(2, "0")}` };
      const news = { dating: "official" as const, visitLine: null };
      if (familyCallLine(asked, news) === asked.line) continue;
      expect(familyCallReplies(asked, news)[0]?.text).toContain("milwaunga");
      return;
    }
    throw new Error("no call asked about the special someone");
  });

  it("gives every line its own replies with unique ids", () => {
    const ids = REPLIES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
