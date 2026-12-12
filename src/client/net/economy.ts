import type { EconomyView } from "../../worker/economy/view";
import { apiFetch } from "../api";
import { noteMood } from "../mood";

/** Told the bank balance each economy answer carries (rent, bills, the family's send-off). */
const balanceListeners = new Set<(balance: number) => void>();
let lastBalance: number | null = null;
/** Listens for the balance; told the last one seen at once, in case it came before the listener. */
export function onEconomyBalance(listener: (balance: number) => void): () => void {
  balanceListeners.add(listener);
  if (lastBalance !== null) listener(lastBalance);
  return () => balanceListeners.delete(listener);
}

/** Every economy answer carries the mood and the balance: keep the HUD's copies current. */
function seeMood(json: unknown): void {
  const { mood, balance } = (json ?? {}) as { mood?: { value?: unknown }; balance?: unknown };
  if (typeof mood?.value === "number") noteMood(mood.value);
  if (typeof balance !== "number") return;
  lastBalance = balance;
  for (const l of balanceListeners) l(balance);
}

export type { EconomyView };

/** A UPI history row; `card` rows were paid on the Udhaar card and did not touch the bank balance. */
export type UpiTxn = { id: number; amount: number; balanceAfter: number; note: string; at: number; card?: boolean };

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

/** Petting or feeding an animal in the street: the server lifts the mood, once per animal per game day. */
export async function petAnimalMood(animal: string, act: "pet" | "feed", n: number): Promise<EconomyResult> {
  return economyPost("/mood/animal", { animal, act, n });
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
