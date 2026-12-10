import { realMsPerGameDay, realToGame, startOfGameDay } from "./clock";
import { gameDateKey } from "./jobs/game-time";
import { headlineSlots, postTemplates, templateSlots } from "./linkedout";
import type { ScriptedCharacter } from "./schema/scripted";

/**
 * Scripted Characters post on a schedule with no cron and no stored rows (ADR 0001, 0005):
 * what a character posted on a game day is a pure function of the character and that day,
 * worked out when a feed is read. The same inputs always give the same Post, so every
 * Player sees the same world and a Post never changes after it appears.
 */

/** Ids of virtual Posts start with this, so they can never collide with a stored Post's id. */
export const VIRTUAL_POST_PREFIX = "sp:";

export type VirtualPost = {
  id: string;
  authorId: string;
  characterId: string;
  templateId: string;
  slotValues: Record<string, string>;
  createdAt: number;
};

/** A character as the post generator needs them. */
export type Poster = Pick<ScriptedCharacter, "id" | "persona"> & { playerId: string; retiredAt?: number | null };

export function isVirtualPostId(id: string): boolean {
  return id.startsWith(VIRTUAL_POST_PREFIX);
}

/** FNV-1a: a small string hash that is the same on every runtime. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a seeded random number generator returning [0, 1). */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What the character posted on one game day (at most one Post), or null. Seed: character + game day. */
export function postOnDay(poster: Poster, dayKey: string, dayStart: number, dayLength: number): VirtualPost | null {
  const random = rng(hash(`${poster.id}|${dayKey}`));
  if (random() >= poster.persona.postsPerDay) return null;
  const templateId = poster.persona.templates[Math.floor(random() * poster.persona.templates.length)];
  const template = postTemplates.find((t) => t.id === templateId);
  if (!template) return null;
  const createdAt = dayStart + Math.floor(random() * dayLength);
  const slotValues: Record<string, string> = {};
  for (const slot of templateSlots(template)) {
    const options = headlineSlots[slot] ?? [];
    const option = options[Math.floor(random() * options.length)];
    if (!option) return null;
    slotValues[slot] = option.id;
  }
  return {
    id: `${VIRTUAL_POST_PREFIX}${poster.id}:${dayKey}`,
    authorId: poster.playerId,
    characterId: poster.id,
    templateId: template.id,
    slotValues,
    createdAt,
  };
}

/** Where a page continues: the last Post's time and id (newest first). */
export type PostPosition = { createdAt: number; id: string };

/**
 * The newest virtual Posts by `posters` that are at or before `now` and no older than `windowMs`,
 * strictly after `cursor` in newest-first order, at most `limit` of them. Walks game days
 * backwards and stops once it has `limit` Posts, so a page costs a few days of hashing, not the
 * whole window. A retired character posts nothing from their `retiredAt` on.
 */
export function virtualPosts(opts: {
  posters: readonly Poster[];
  now: number;
  windowMs: number;
  limit: number;
  cursor?: PostPosition;
}): VirtualPost[] {
  const { posters, now, windowMs, limit, cursor } = opts;
  const found: VirtualPost[] = [];
  const oldest = now - windowMs;
  let t = cursor ? Math.min(cursor.createdAt, now) : now;
  while (t >= oldest && found.length < limit && posters.length > 0) {
    const g = realToGame(t);
    const dayStart = Math.ceil(startOfGameDay(g.year, g.month, g.day));
    const dayLength = Math.floor(realMsPerGameDay(g.year, g.month));
    const dayKey = gameDateKey(dayStart);
    for (const poster of posters) {
      const post = postOnDay(poster, dayKey, dayStart, dayLength);
      if (!post || post.createdAt > now || post.createdAt < oldest) continue;
      if (poster.retiredAt != null && post.createdAt >= poster.retiredAt) continue;
      if (
        cursor &&
        !(post.createdAt < cursor.createdAt || (post.createdAt === cursor.createdAt && post.id < cursor.id))
      )
        continue;
      found.push(post);
    }
    t = dayStart - 1;
  }
  found.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
  return found.slice(0, limit);
}
