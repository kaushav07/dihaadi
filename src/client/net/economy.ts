import type { EconomyView } from "../../worker/economy/view";
import { apiFetch } from "../api";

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
  return res.ok ? ((await res.json()) as EconomyView) : null;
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
  return { ok: true, view: json as EconomyView & Record<string, unknown> };
}
