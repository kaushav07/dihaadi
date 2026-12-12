import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { lives } from "./life";

/**
 * Friends, the story and collections. Every table references `lives.player_id` with
 * `on delete cascade`, so starting over erases them.
 */

/**
 * A Player's Friendship with one of the recurring friends (`src/shared/social/friends.ts`).
 * `daily` is the game day key each action was last done (`{ "chai": "2027-4-8" }`), so each
 * happens once a day; `helped_week` is the week help was last given.
 */
export const friendships = sqliteTable(
  "friendships",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    friendId: text("friend_id").notNull(),
    points: integer("points").notNull().default(0),
    daily: text("daily", { mode: "json" }).$type<Record<string, string>>().notNull(),
    helpedWeek: text("helped_week"),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.friendId] })],
);

/**
 * A weekend plan the Player answered (`<template>@<saturday>`): said yes to, turned up for, or
 * skipped (said no, or backed out). `accepted_at` is when they answered.
 */
export const friendPlans = sqliteTable(
  "friend_plans",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    planId: text("plan_id").notNull(),
    status: text("status", { enum: ["accepted", "done", "skipped"] }).notNull(),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }).notNull(),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.planId] })],
);

/** The ₹500 Bunty borrows: at most one per Life, ever. */
export const friendLoans = sqliteTable("friend_loans", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  friendId: text("friend_id").notNull(),
  amount: integer("amount").notNull(),
  status: text("status", { enum: ["lent", "returned", "declined"] }).notNull(),
  reminders: integer("reminders").notNull().default(0),
  lentAt: integer("lent_at", { mode: "timestamp_ms" }).notNull(),
  returnedAt: integer("returned_at", { mode: "timestamp_ms" }),
});

/**
 * What a Player has collected: `place` (a place key stood in), `zone` (a market, landmark or mall
 * walked into) or `dish` (a "Dilli ka Khana" dish eaten at its place). Written once each.
 */
export const collectionStamps = sqliteTable(
  "collection_stamps",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["place", "zone", "dish"] }).notNull(),
    itemId: text("item_id").notNull(),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.kind, t.itemId] })],
);

/** Rewards taken, once each: a story chapter (`story:3`) or a badge (`badge:mall-hopper`). */
export const socialClaims = sqliteTable(
  "social_claims",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => lives.playerId, { onDelete: "cascade" }),
    claimId: text("claim_id").notNull(),
    reward: integer("reward").notNull(),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.claimId] })],
);

export type FriendshipRow = typeof friendships.$inferSelect;
export type FriendLoanRow = typeof friendLoans.$inferSelect;

/**
 * The badge title a Player shows on their LinkedOut profile, next to the headline. Only a badge
 * whose reward they have claimed in Dilli Diary can be chosen; no row means none shown.
 */
export const headlineTitles = sqliteTable("headline_titles", {
  playerId: text("player_id")
    .primaryKey()
    .references(() => lives.playerId, { onDelete: "cascade" }),
  badgeId: text("badge_id").notNull(),
  setAt: integer("set_at", { mode: "timestamp_ms" }).notNull(),
});
