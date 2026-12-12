import { Hono } from "hono";
import { z } from "zod";
import { dmTemplateSlots, dmTemplates, renderDm } from "../../shared/linkedout";
import type { SessionDeps } from "../auth/require-player";
import {
  DM_PAGE_SIZE,
  dmStore,
  type InboxCursor,
  MAX_MESSAGES_PER_DAY,
  startOfUtcDay,
  type ThreadCursor,
} from "./dm-store";
import { networkStore } from "./network-store";

const ListQuery = z.object({ after: z.string().max(200).optional() });
const Cursor = z.tuple([z.number().int(), z.string()]);

// `.strict()` so nothing but a template id and option ids can ride along: no free text in v0.1.
const SendBody = z.strictObject({
  templateId: z.string(),
  values: z.record(z.string(), z.string()),
});

function parseCursor(raw: string): [number, string] | null {
  try {
    const parsed = Cursor.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Direct messages between Connections. Mounted under `/api/linkedout/messages` after
 * `requirePlayer`, so the signed-in Player is `c.get("playerId")`.
 *
 * Everything is fetched when the Player opens the Messages tab or the laptop (the unread count),
 * never on a timer: polling would spend requests for nothing (docs/free-tier-budget.md).
 */
export function dmRoutes(deps: SessionDeps) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();

  function parseAfter(raw: string | undefined): { ok: true; after: [number, string] | undefined } | { ok: false } {
    if (raw === undefined) return { ok: true, after: undefined };
    const cursor = parseCursor(raw);
    return cursor ? { ok: true, after: cursor } : { ok: false };
  }

  app.get("/", async (c) => {
    const query = ListQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "invalid_query" }, 400);
    const parsed = parseAfter(query.data.after);
    if (!parsed.ok) return c.json({ error: "invalid_cursor" }, 400);
    const after: InboxCursor | undefined = parsed.after && { lastMessageAt: parsed.after[0], key: parsed.after[1] };

    const me = c.get("playerId");
    const rows = await dmStore(deps.db(c.env)).listConversations(me, after);
    const items = rows.slice(0, DM_PAGE_SIZE);
    const last = items.at(-1);
    return c.json({
      items: items.map((r) => ({
        playerId: r.otherId,
        name: r.name,
        avatarUrl: r.avatarUrl,
        unread: r.unread,
        lastMessage: {
          senderId: r.lastSenderId,
          mine: r.lastSenderId === me,
          text: renderDm(r.last),
          createdAt: r.lastMessageAt,
        },
      })),
      nextCursor: rows.length > DM_PAGE_SIZE && last ? JSON.stringify([last.lastMessageAt, last.key]) : null,
    });
  });

  app.get("/unread-count", async (c) => {
    return c.json({ count: await dmStore(deps.db(c.env)).unreadCount(c.get("playerId")) });
  });

  app.get("/:playerId", async (c) => {
    const query = ListQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "invalid_query" }, 400);
    const parsed = parseAfter(query.data.after);
    if (!parsed.ok) return c.json({ error: "invalid_cursor" }, 400);
    const after: ThreadCursor | undefined = parsed.after && { createdAt: parsed.after[0], id: parsed.after[1] };

    const me = c.get("playerId");
    const rows = await dmStore(deps.db(c.env)).listMessages(me, c.req.param("playerId"), after);
    const items = rows.slice(0, DM_PAGE_SIZE);
    const last = items.at(-1);
    return c.json({
      items: items.map((m) => ({
        id: m.id,
        mine: m.senderId === me,
        text: renderDm(m),
        createdAt: m.createdAt,
      })),
      nextCursor: rows.length > DM_PAGE_SIZE && last ? JSON.stringify([last.createdAt, last.id]) : null,
    });
  });

  app.post("/:playerId", async (c) => {
    const me = c.get("playerId");
    const other = c.req.param("playerId");
    const body = SendBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const template = dmTemplates.find((t) => t.id === body.data.templateId);
    if (!template) return c.json({ error: "unknown_template" }, 400);
    const slots = new Set(dmTemplateSlots(template));
    const extra = Object.keys(body.data.values).some((k) => !slots.has(k));
    if (extra || renderDm(body.data) === null) return c.json({ error: "invalid_message" }, 400);

    if (other === me) return c.json({ error: "cannot_message_self" }, 400);
    const network = networkStore(deps.db(c.env));
    if (!(await network.playerExists(other))) return c.json({ error: "not_found" }, 404);
    if ((await network.connectionState(me, other)) !== "connected") return c.json({ error: "not_connected" }, 403);

    const now = deps.now();
    const store = dmStore(deps.db(c.env));
    if ((await store.sentSince(me, startOfUtcDay(now))) >= MAX_MESSAGES_PER_DAY) {
      return c.json({ error: "too_many_messages" }, 429);
    }
    const message = await store.send(me, other, body.data, crypto.randomUUID(), new Date(now));
    if (!message) return c.json({ error: "too_many_messages" }, 429);
    return c.json({ id: message.id, mine: true, text: renderDm(message), createdAt: message.createdAt }, 201);
  });

  app.post("/:playerId/read", async (c) => {
    await dmStore(deps.db(c.env)).markRead(c.get("playerId"), c.req.param("playerId"), new Date(deps.now()));
    return c.json({ ok: true });
  });

  return app;
}
