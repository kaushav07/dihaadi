import { useEffect, useState } from "preact/hooks";
import { type QuestPlace, type QuestStatus, questGiversAt } from "../../../shared/quests/engine";
import { questById } from "../../../shared/quests/quests";
import { fetchQuests, questAct, type SideQuestState } from "../../net/api";

/** What the client knows of today's side quests, shared by the quest panel, the phone app and the game. */
type State = {
  loaded: boolean;
  day: string | null;
  rows: Record<string, SideQuestState>;
  /** Act objective progress by quest id, for today, as the server counted it. */
  progress: Record<string, number>;
};

let state: State = { loaded: false, day: null, rows: {}, progress: {} };
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const l of [...listeners]) l();
}

export function questState(): State {
  return state;
}

/** Today's status of a quest. */
export function questStatus(id: string): QuestStatus {
  return state.rows[id]?.status ?? "none";
}

/** Loads today's quests, and their act progress, from the server. */
export async function refreshQuests(): Promise<void> {
  const today = await fetchQuests();
  if (!today) return;
  const rows: Record<string, SideQuestState> = {};
  const progress: Record<string, number> = {};
  for (const q of today.quests) {
    rows[q.questId] = q;
    if (q.progress > 0) progress[q.questId] = q.progress;
  }
  set({ loaded: true, day: today.day, rows, progress });
}

/** Counts one act toward a quest on the server (so a reload keeps it); the new count, or null if it did not count. */
export async function addProgress(questId: string, act: string, animal: string): Promise<number | null> {
  const count = await questAct(questId, act, animal);
  if (count !== null) set({ ...state, progress: { ...state.progress, [questId]: count } });
  return count;
}

export function setRow(row: SideQuestState) {
  set({ ...state, rows: { ...state.rows, [row.questId]: row } });
}

/** Quests accepted today and not done yet. */
export function activeQuests() {
  return Object.values(state.rows)
    .filter((r) => r.status === "accepted")
    .flatMap((r) => {
      const quest = questById(r.questId);
      return quest ? [{ quest, row: r }] : [];
    });
}

export function useQuestState(): State {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return state;
}

/** For the game scenes: the givers around now, with whether the Player has taken their quest on or done it today. */
export function giversWithStatus(
  place: QuestPlace,
  zone: string | null,
  hour: number,
  festivals: readonly string[] = [],
  month: number | null = null,
) {
  return questGiversAt(place, zone, hour, festivals, month).map((g) => ({ ...g, status: questStatus(g.questId) }));
}
