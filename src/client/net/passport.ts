import type { ShareCard } from "../../shared/passport/card";
import type { PageView, PassportPage } from "../../shared/passport/stamps";
import type { Tutorial, TutorialStepId } from "../../shared/tutorial";
import { apiFetch } from "../api";

/** A stamp just earned, as the server names it for the toast. */
export type FreshStamp = { id: string; name: string; page: PassportPage; art: number };

export type PassportState = { pages: PageView[]; fresh: FreshStamp[]; card: ShareCard };

async function get<T>(path: string): Promise<T | null> {
  const res = await apiFetch(path);
  return res.ok ? ((await res.json()) as T) : null;
}

async function post<T>(path: string, body: unknown = {}): Promise<T | null> {
  const res = await apiFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok ? ((await res.json()) as T) : null;
}

/** The Delhi Passport book and the share card; also records any stamps just earned. */
export function fetchPassport(): Promise<PassportState | null> {
  return get<PassportState>("/passport");
}

/** Only the stamps just earned (cheap, for the toast). */
export async function checkPassport(): Promise<FreshStamp[]> {
  return (await post<{ fresh: FreshStamp[] }>("/passport/check"))?.fresh ?? [];
}

export async function fetchTutorial(): Promise<Tutorial | null> {
  return (await get<{ tutorial: Tutorial }>("/tutorial"))?.tutorial ?? null;
}

export async function passTutorialStep(step: TutorialStepId): Promise<Tutorial | null> {
  return (await post<{ tutorial: Tutorial }>("/tutorial/step", { step }))?.tutorial ?? null;
}

export async function skipTutorialNow(): Promise<Tutorial | null> {
  return (await post<{ tutorial: Tutorial }>("/tutorial/skip"))?.tutorial ?? null;
}
