import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { players } from "./auth";

/**
 * A direct-message conversation between two Players on LinkedOut. The primary key is the pair key:
 * the two Player ids sorted and joined (same as `connections`), so a pair has one conversation.
 * `lowId` is the smaller id, `highId` the larger.
 *
 * The latest message is copied onto the conversation so the inbox is one indexed read with no
 * join. Each participant has a `lastReadAt`; a conversation is unread for a Player when the latest
 * message is newer than their `lastReadAt` and someone else sent it. Sending is one conversation
 * upsert plus one message insert; reading is one update. Nothing is written by polling.
 */
export const conversations = sqliteTable(
  "conversations",
  {
    pairKey: text("pair_key").primaryKey(),
    lowId: text("low_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    highId: text("high_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" }).notNull(),
    lastSenderId: text("last_sender_id").notNull(),
    lastTemplateId: text("last_template_id").notNull(),
    lastValues: text("last_values", { mode: "json" }).$type<Record<string, string>>().notNull(),
    lowLastReadAt: integer("low_last_read_at", { mode: "timestamp_ms" }),
    highLastReadAt: integer("high_last_read_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("conversations_low").on(t.lowId, t.lastMessageAt, t.pairKey),
    index("conversations_high").on(t.highId, t.lastMessageAt, t.pairKey),
  ],
);

/**
 * One message: a template id plus one option id per slot, never free text (v0.1). Rendered on read.
 * The sender index serves the daily send limit.
 */
export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    pairKey: text("pair_key")
      .notNull()
      .references(() => conversations.pairKey, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    templateId: text("template_id").notNull(),
    slotValues: text("slot_values", { mode: "json" }).$type<Record<string, string>>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("messages_thread").on(t.pairKey, t.createdAt, t.id),
    index("messages_sender").on(t.senderId, t.createdAt),
  ],
);
