import { describe, expect, it } from "vitest";
import { SHOW_CHAPTERS } from "../../shared/horror/aakhri-show";
import { CHAPTERS } from "../../shared/horror/chapters";
import { economyHarness } from "./harness.test-util";

type HorrorView = {
  id: string;
  chapter: number;
  done: boolean;
  title: string | null;
  current: { choices: unknown[]; correct?: string } | null;
};
const horror = (v: unknown, id = "nauvi") =>
  (v as { horror: { stories: HorrorView[] } }).horror.stories.find((s) => s.id === id) as HorrorView;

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
    expect(horror(end).title).toBe("Nauvi Chitthi");
  });

  it("completes Aakhri Show with forced rolls, stamps it and keeps story 1 separate", async () => {
    const h = economyHarness(undefined, () => 0);
    const cookie = await h.withLife();
    for (let i = 0; i < 4; i++) {
      h.at(2027, 2, 10 + i, 23);
      const r = await h.post(cookie, "/horror/attempt", { story: "aakhri-show", choice: SHOW_CHAPTERS[i]?.correct });
      expect(r.status).toBe(201);
    }
    const end = await h.view(cookie);
    expect(horror(end, "aakhri-show").title).toBe("Aakhri Show");
    expect(horror(end, "aakhri-show").chapter).toBe(0);
    expect(horror(end).chapter).toBe(0);
    expect(horror(end).title).toBeNull();
  });

  it("limits each story to one attempt a night separately", async () => {
    const h = economyHarness(undefined, () => 0);
    const cookie = await h.withLife();
    h.at(2027, 2, 10, 23);
    await h.post(cookie, "/horror/attempt", { choice: CHAPTERS[0]?.correct });
    const other = await h.post(cookie, "/horror/attempt", { story: "aakhri-show", choice: SHOW_CHAPTERS[0]?.correct });
    expect(other.status).toBe(201);
    const again = await h.post(cookie, "/horror/attempt", { story: "aakhri-show", choice: SHOW_CHAPTERS[1]?.correct });
    expect(again.body.error).toBe("tonight_done");
    const bad = await h.post(cookie, "/horror/attempt", { story: "nope", choice: "x" });
    expect(bad.body.error).toBe("no_story");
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
