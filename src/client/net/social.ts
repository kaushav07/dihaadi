import type { BadgeView, Dish } from "../../shared/social/collections";
import type { ActionError, FriendAction, FriendId } from "../../shared/social/friends";
import type { FriendThread } from "../../shared/social/inbox";
import type { LoanStatus } from "../../shared/social/loan";
import type { Plan, PlanStatus, PlanTemplate } from "../../shared/social/plans";
import type { Chapter, StoryFacts, StoryHome } from "../../shared/social/story";
import { apiFetch } from "../api";

/** What every POST here answers: the body, or the error code. */
export type Answer = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

async function post(path: string, body: unknown = {}): Promise<Answer> {
  const res = await apiFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, body: json };
  return { ok: false, error: typeof json.error === "string" ? json.error : `http_${res.status}` };
}

async function get<T>(path: string): Promise<T | null> {
  const res = await apiFetch(path);
  return res.ok ? ((await res.json()) as T) : null;
}

export type FriendView = {
  id: FriendId;
  points: number;
  level: number;
  levelName: string;
  toNext: number | null;
  here: boolean;
  actions: { action: FriendAction; price: number; error: ActionError | "no_life" | "in_transit" | null }[];
};

export type FriendsState = {
  day: string;
  friends: FriendView[];
  plans: (Plan & { status: PlanStatus; open: boolean })[];
  loan: {
    status?: LoanStatus;
    reminders?: number;
    offered: boolean;
    amount: number;
  };
  /** The Player's home, for filling {home}, {area}... in the friends' words. */
  home: StoryHome;
  threads: FriendThread[];
};

export const fetchFriends = () => get<FriendsState>("/api/friends");
export const friendAct = (id: FriendId, action: FriendAction) => post(`/api/friends/${id}/${action}`);
export const acceptPlan = (planId: string) => post(`/api/friends/plans/${encodeURIComponent(planId)}/accept`);
export const keepPlan = (planId: string) => post(`/api/friends/plans/${encodeURIComponent(planId)}/keep`);
export const skipPlan = (planId: string) => post(`/api/friends/plans/${encodeURIComponent(planId)}/skip`);

/** What keeping a plan answers: the outing to play. */
export type Outing = {
  planId: string;
  line: string;
  scene: PlanTemplate["scene"];
  bill: PlanTemplate["bill"] & { total: number; share: number };
  points: number;
  mood: { delta: number; value: number };
  bankBalance: number;
};
export const lendLoan = () => post("/api/friends/loan/lend");
export const declineLoan = () => post("/api/friends/loan/decline");
export const remindLoan = () => post("/api/friends/loan/remind");

export type StoryState = {
  chapters: { n: number; title: string; where: string; done: boolean }[];
  current: (Chapter & { progress: { have: number; need: number }[]; met: boolean }) | null;
  facts: Partial<StoryFacts>;
};

export const fetchStory = () => get<StoryState>("/api/story");
export const claimChapter = () => post("/api/story/claim");

export type CollectionsState = {
  dishes: (Dish & { eaten: boolean })[];
  badges: (BadgeView & { claimed: boolean })[];
  stations: number;
};

export const fetchCollections = () => get<CollectionsState>("/api/collections");
export const claimBadge = (id: string) => post(`/api/collections/badges/${encodeURIComponent(id)}/claim`);
/** Stamps where the Player is now, and the Zone they walked into (if any). */
export const stampHere = (zone: string | null) => post("/api/collections/stamp", { zone });
