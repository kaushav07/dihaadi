import type { rishteView } from "../../worker/economy/rishte";
import { apiFetch } from "../api";

/** The Rishte app's view: dating, this season's wedding invites and Mummy-Papa's visit. */
export type RishteView = Awaited<ReturnType<typeof rishteView>>;

export async function fetchRishte(): Promise<RishteView | null> {
  const res = await apiFetch("/api/economy/rishte").catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()) as RishteView;
}
