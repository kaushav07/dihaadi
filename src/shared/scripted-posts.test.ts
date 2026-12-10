import { describe, expect, it } from "vitest";
import { renderPost } from "./linkedout";
import { scriptedCharacters } from "./scripted-characters";
import { isVirtualPostId, type PostPosition, type VirtualPost, virtualPosts } from "./scripted-posts";

const NOW = Date.UTC(2027, 2, 10, 12);
const WEEK = 7 * 86_400_000;
const posters = scriptedCharacters.slice(0, 6);

function all(over: Partial<Parameters<typeof virtualPosts>[0]> = {}) {
  return virtualPosts({ posters, now: NOW, windowMs: WEEK, limit: 1000, ...over });
}

describe("virtualPosts", () => {
  it("gives the same Posts every time, whatever order the posters are in", () => {
    const first = all();
    expect(first.length).toBeGreaterThan(20);
    expect(all()).toEqual(first);
    expect(all({ posters: [...posters].reverse() })).toEqual(first);
  });

  it("changes nothing about a past Post as time moves on", () => {
    const earlier = all({ now: NOW });
    const later = all({ now: NOW + 3_600_000 });
    const known = new Set(later.map((p) => p.id));
    for (const p of earlier) if (p.createdAt >= NOW + 3_600_000 - WEEK) expect(known.has(p.id)).toBe(true);
    for (const p of later) {
      const before = earlier.find((e) => e.id === p.id);
      if (before) expect(before).toEqual(p);
    }
  });

  it("is newest first, never in the future, inside the window, and renders", () => {
    const posts = all();
    for (let i = 1; i < posts.length; i++) {
      const [a, b] = [posts[i - 1] as VirtualPost, posts[i] as VirtualPost];
      expect(a.createdAt > b.createdAt || (a.createdAt === b.createdAt && a.id > b.id)).toBe(true);
    }
    for (const p of posts) {
      expect(p.createdAt).toBeLessThanOrEqual(NOW);
      expect(p.createdAt).toBeGreaterThanOrEqual(NOW - WEEK);
      expect(isVirtualPostId(p.id)).toBe(true);
      expect(renderPost({ templateId: p.templateId, values: p.slotValues })).not.toBeNull();
    }
  });

  it("has at most one Post per character per game day, from their favourite templates", () => {
    const posts = all();
    expect(new Set(posts.map((p) => p.id)).size).toBe(posts.length);
    for (const p of posts) {
      const who = posters.find((c) => c.id === p.characterId);
      expect(who?.persona.templates).toContain(p.templateId);
      expect(p.authorId).toBe(who?.playerId);
    }
  });

  it("pages through exactly the same Posts as one big read", () => {
    const everything = all();
    const paged: VirtualPost[] = [];
    let cursor: PostPosition | undefined;
    for (let guard = 0; guard < 100; guard++) {
      const page = virtualPosts({ posters, now: NOW, windowMs: WEEK, limit: 7, cursor });
      if (page.length === 0) break;
      paged.push(...page);
      const last = page.at(-1) as VirtualPost;
      cursor = { createdAt: last.createdAt, id: last.id };
    }
    expect(paged.map((p) => p.id)).toEqual(everything.map((p) => p.id));
  });

  it("stops a retired character from posting after they left", () => {
    const who = posters[0];
    if (!who) throw new Error("no poster");
    const retiredAt = NOW - 2 * 86_400_000;
    const posts = virtualPosts({
      posters: [{ ...who, retiredAt }],
      now: NOW,
      windowMs: WEEK,
      limit: 1000,
    });
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.every((p) => p.createdAt < retiredAt)).toBe(true);
  });

  it("posts about as often as the persona says", () => {
    const who = posters[0];
    if (!who) throw new Error("no poster");
    const posts = virtualPosts({ posters: [who], now: NOW, windowMs: 30 * 86_400_000, limit: 10_000 });
    const days = (30 * 86_400_000) / (86_400_000 / 31);
    expect(posts.length / days).toBeGreaterThan(who.persona.postsPerDay / 2);
    expect(posts.length / days).toBeLessThan(who.persona.postsPerDay * 1.5);
  });
});
