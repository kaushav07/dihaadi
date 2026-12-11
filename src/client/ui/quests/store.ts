import { useEffect, useState } from "preact/hooks";
import { type QuestPlace, type QuestStatus, questGiversAt } from "../../../shared/quests/engine";
import { questById } from "../../../shared/quests/quests";
import { fetchQuests, type SideQuestState } from "../../net/api";

/** What the client knows of today's side quests, shared by the quest panel, the phone app and the game. */
type State = {
  loaded: boolean;
  day: string | null;
  rows: Record<string, SideQuestState>;
  /** Act objective progress by quest id, for today. */
  progress: Record<string, number>;
};

let state: State = { loaded: false, day: null, rows: {}, progress: {} };
const listeners = new Set<() => void>();

const progressKey = (day: string) => `dihaadi.quest-progress.${day}`;

function loadProgress(day: string): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(progressKey(day)) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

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

/** Loads today's quests from the server. The day rolling over clears act progress. */
export async function refreshQuests(): Promise<void> {
  const today = await fetchQuests();
  if (!today) return;
  const rows: Record<string, SideQuestState> = {};
  for (const q of today.quests) rows[q.questId] = q;
  set({
    loaded: true,
    day: today.day,
    rows,
    progress: state.day === today.day ? state.progress : loadProgress(today.day),
  });
}

/** Counts one act toward a quest; returns the new count. */
export function addProgress(questId: string): number {
  const count = (state.progress[questId] ?? 0) + 1;
  const progress = { ...state.progress, [questId]: count };
  if (state.day) {
    try {
      sessionStorage.setItem(progressKey(state.day), JSON.stringify(progress));
    } catch {
      // Private mode: progress lives in memory only.
    }
  }
  set({ ...state, progress });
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
