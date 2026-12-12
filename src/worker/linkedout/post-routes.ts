import { Hono } from "hono";
import { z } from "zod";
import { postTemplates, reactions, renderPost, templateSlots } from "../../shared/linkedout";
import type { SessionDeps } from "../auth/require-player";
import { MAX_POSTS_PER_DAY, type PostCursor, postStore } from "./post-store";

/** Strict: a stray `text` (or any other) field is refused, since v0.1 has no free text. */
const CreateBody = z.strictObject({
  templateId: z.string(),
  values: z.record(z.string(), z.string()),
});
const ReactBody = z.strictObject({ kind: z.string() });
const ListQuery = z.object({ after: z.string().max(200).optional() });
const Cursor = z.tuple([z.number().int(), z.string()]);

function parseCursor(raw: string): PostCursor | null {
  try {
    const parsed = Cursor.safeParse(JSON.parse(raw));
    return parsed.success ? { createdAt: parsed.data[0], id: parsed.data[1] } : null;
  } catch {
    return null;
  }
}

function pageBody(page: { items: unknown[]; next: PostCursor | null }) {
  return { items: page.items, nextCursor: page.next ? JSON.stringify([page.next.createdAt, page.next.id]) : null };
}

/**
 * Posts, reactions and the feed. Mounted under `/api/linkedout` after `requirePlayer`.
 *
 * Posts are public to every signed-in Player (they show on the author's profile); the feed
 * is the narrower view: your posts, your Connections' and those you Follow.
 */
export function postRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();

  /** Reads `?after=`: undefined means the first page, null means the cursor is bad. */
  function cursorOf(query: Record<string, string | undefined>): PostCursor | undefined | null {
    const parsed = ListQuery.safeParse(query);
    if (!parsed.success) return null;
    return parsed.data.after === undefined ? undefined : parseCursor(parsed.data.after);
  }

  app.post("/posts", async (c) => {
    const body = CreateBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const template = postTemplates.find((t) => t.id === body.data.templateId);
    if (!template) return c.json({ error: "unknown_template" }, 400);
    // Keep only the slots this template uses.
    const values = Object.fromEntries(
      templateSlots(template).flatMap((slot) => {
        const value = body.data.values[slot];
        return value === undefined ? [] : [[slot, value]];
      }),
    );
    if (renderPost({ templateId: template.id, values }) === null) return c.json({ error: "invalid_post" }, 400);

    const me = c.get("playerId");
    const store = postStore(deps.db(c.env));
    const now = new Date(deps.now());
    if ((await store.countRecent(me, now)) >= MAX_POSTS_PER_DAY) return c.json({ error: "daily_post_limit" }, 429);
    const id = deps.newId();
    if (!(await store.create({ id, authorId: me, templateId: template.id, values }, now))) {
      return c.json({ error: "daily_post_limit" }, 429);
    }
    const post = await store.get(id, me);
    return post ? c.json(post, 201) : c.json({ error: "not_found" }, 404);
  });

  app.delete("/posts/:id", async (c) => {
    const ok = await postStore(deps.db(c.env)).deleteOwn(c.get("playerId"), c.req.param("id"));
    return ok ? c.json({ deleted: true }) : c.json({ error: "not_found" }, 404);
  });

  app.put("/posts/:id/reaction", async (c) => {
    const body = ReactBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    if (!reactions.some((r) => r.id === body.data.kind)) return c.json({ error: "unknown_reaction" }, 400);
    const store = postStore(deps.db(c.env));
    const postId = c.req.param("id");
    if (!(await store.exists(postId))) return c.json({ error: "not_found" }, 404);
    const me = c.get("playerId");
    await store.react(postId, me, body.data.kind);
    return c.json(await store.reactionSummary(postId, me));
  });

  app.delete("/posts/:id/reaction", async (c) => {
    const store = postStore(deps.db(c.env));
    const postId = c.req.param("id");
    const me = c.get("playerId");
    await store.unreact(postId, me);
    return c.json(await store.reactionSummary(postId, me));
  });

  app.get("/feed", async (c) => {
    const cursor = cursorOf(c.req.query());
    if (cursor === null) return c.json({ error: "invalid_cursor" }, 400);
    return c.json(pageBody(await postStore(deps.db(c.env)).feed(c.get("playerId"), new Date(deps.now()), cursor)));
  });

  app.get("/players/:id/posts", async (c) => {
    const cursor = cursorOf(c.req.query());
    if (cursor === null) return c.json({ error: "invalid_cursor" }, 400);
    return c.json(
      pageBody(
        await postStore(deps.db(c.env)).byAuthor(c.req.param("id"), c.get("playerId"), new Date(deps.now()), cursor),
      ),
    );
  });

  return app;
}
