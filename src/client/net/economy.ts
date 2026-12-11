import type { EconomyView } from "../../worker/economy/view";
import { apiFetch } from "../api";
import { noteMood } from "../mood";

/** Every economy answer carries the mood: keep the HUD's copy current. */
function seeMood(json: unknown): void {
  const mood = (json as { mood?: { value?: unknown } } | null)?.mood;
  if (typeof mood?.value === "number") noteMood(mood.value);
}

export type { EconomyView };

export type UpiTxn = { id: number; amount: number; balanceAfter: number; note: string; at: number };

export type Opening = {
  id: string;
  companyId: string;
  companyName: string;
  level: string;
  title: string;
  ctcMin: number;
  ctcMax: number;
  stretch: boolean;
  interviewed: boolean;
  questions: { id: string; q: string; options: string[] }[];
};

export type EconomyResult = { ok: true; view: EconomyView & Record<string, unknown> } | { ok: false; error: string };

export async function fetchEconomy(): Promise<EconomyView | null> {
  const res = await apiFetch("/api/economy");
  if (!res.ok) return null;
  const view = (await res.json()) as EconomyView;
  seeMood(view);
  return view;
}

/** The mood only (cheap), for the HUD. */
export async function refreshMood(): Promise<void> {
  const res = await apiFetch("/api/economy/mood").catch(() => null);
  if (res?.ok) seeMood(await res.json());
}

/** Joining in a street event (the baraat dance): the server checks it is on here, once a day. */
export async function joinStreetEvent(event: string): Promise<EconomyResult> {
  return economyPost("/mood/event", { event });
}

export async function fetchUpi(before: number | null = null): Promise<UpiTxn[]> {
  const res = await apiFetch(`/api/economy/upi${before ? `?before=${before}` : ""}`);
  return res.ok ? ((await res.json()) as { txns: UpiTxn[] }).txns : [];
}

export async function fetchOpenings(): Promise<Opening[]> {
  const res = await apiFetch("/api/economy/career/openings");
  return res.ok ? ((await res.json()) as { openings: Opening[] }).openings : [];
}

/** Any economy change: `/home/move`, `/fd`, `/card/pay`, … */
export async function economyPost(path: string, body: unknown = {}): Promise<EconomyResult> {
  const res = await apiFetch(`/api/economy${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return { ok: false, error: typeof json.error === "string" ? json.error : `http_${res.status}` };
  seeMood(json);
  return { ok: true, view: json as EconomyView & Record<string, unknown> };
}
