import { describe, expect, it } from "vitest";
import { CHAPTERS } from "../../shared/horror/chapters";
import { economyHarness } from "./harness.test-util";

type HorrorView = { chapter: number; done: boolean; current: { choices: unknown[]; correct?: string } | null };
const horror = (v: unknown) => (v as { horror: HorrorView }).horror;

describe("/api/economy/horror/attempt", () => {
  it("is closed in the daytime", async () => {
    const h = economyHarness(undefined, () => 0);
    const cookie = await h.withLife();
    const r = await h.post(cookie, "/horror/attempt", { choice: "leave" });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("daytime");
  });

  it("walks all nine chapters with forced rolls and never leaks the answer", async () => {
    const h = economyHarness(undefined, () => 0);
    const cookie = await h.withLife();
    for (let i = 0; i < 9; i++) {
      h.at(2027, 2, 10 + i, 23);
      const v = horror(await h.view(cookie));
      expect(v.chapter).toBe(i);
      expect(JSON.stringify(v)).not.toContain('"correct"');
      const r = await h.post(cookie, "/horror/attempt", { choice: CHAPTERS[i]?.correct });
      expect(r.status).toBe(201);
    }
    const end = await h.view(cookie);
    expect(horror(end).chapter).toBe(0);
    expect((end as unknown as { horror: { title: string } }).horror.title).toBe("Nauvi Chitthi");
  });

  it("allows one attempt a night and resets on a wrong choice", async () => {
    const h = economyHarness(undefined, () => 0);
    const cookie = await h.withLife();
    h.at(2027, 2, 10, 23);
    await h.post(cookie, "/horror/attempt", { choice: CHAPTERS[0]?.correct });
    h.at(2027, 2, 11, 1);
    expect((await h.post(cookie, "/horror/attempt", { choice: CHAPTERS[1]?.correct })).body.error).toBe("tonight_done");
    h.at(2027, 2, 11, 23);
    const bad = await h.post(cookie, "/horror/attempt", { choice: "look" });
    expect((bad.body.horrorResult as { outcome: string }).outcome).toBe("wrong");
    expect(horror(await h.view(cookie)).chapter).toBe(0);
  });
});
