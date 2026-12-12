import { describe, expect, it } from "vitest";
import { addTyped, KEEP_PER_CHAT, replyFor } from "./wa-replies";

describe("WhatsUpp typed messages", () => {
  it("answers what was said: Mummy about food, Sharma ji about rent", () => {
    expect(replyFor("mummy", "Haan Mummy, khana kha liya", 0)).toContain("Sabzi");
    expect(replyFor("sharma-ji", "Rent kal de dunga", 0)).toContain("5 tareekh");
  });

  it("falls back to the chat's usual replies, and to a friendly one for any other chat", () => {
    expect(replyFor("engineers-2019", "kya scene", 0)).toBe("😂😂");
    expect(replyFor("dating-abc", "hi", 0)).toBe("👍");
  });

  it("adds the message and a reply, ignores blanks, and keeps only the latest", () => {
    expect(addTyped({}, "mummy", "   ")).toEqual({});
    let all = addTyped({}, "mummy", "hello");
    expect(all.mummy?.map((m) => m.from)).toEqual(["me", "them"]);
    for (let i = 0; i < 40; i++) all = addTyped(all, "mummy", `msg ${i}`);
    expect(all.mummy?.length).toBe(KEEP_PER_CHAT);
    expect(all.mummy?.at(-2)?.text).toBe("msg 39");
  });
});
