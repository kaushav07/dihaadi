import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { toast } from "../toasts";
import "./OfficeLife.css";

type Choice = { id: string; label: string; cost: number };
type Gift = { id: string; name: string; emoji: string; price: number };
export type OfficeView = {
  employed: boolean;
  company: { id: string; name: string; hubId: string } | null;
  theme: "glass" | "itpark" | "heritage" | "startup";
  manager: { mood: number; emoji: string; label: string };
  streak: number;
  shift: { date: string; startsAt: number; lateAt: number; endsAt: number; punched: string | null } | null;
  here: { atOffice: boolean; atHome: boolean };
  wfh: { allowance: number; used: number };
  season: "self-review" | "letters" | null;
  selfReview: number | null;
  letter: {
    rating: number;
    hike: number;
    newCtc: number;
    title: string;
    promotedTo: string | null;
    drama: string;
  } | null;
  lunch: { name: string; share: number; answered: boolean } | null;
  santa: { budget: number; options: Gift[]; done: { gave: string; got: string } | null } | null;
  event: { id: string; title: string; line: string; choices: Choice[]; answered: string | null } | null;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const ERRORS: Record<string, string> = {
  no_job: "No Job, no office. LinkedOut has openings.",
  not_at_office: "The biometric machine is at your own office. Travel there first.",
  not_at_home: "WFH is from the home laptop. Go home first.",
  no_shift_now: "No shift open right now. Come back closer to your shift.",
  already_punched: "Already marked for today.",
  already_reviewed: "Self-review already submitted.",
  not_appraisal_season: "Self-reviews open in March.",
  already_answered: "Already answered.",
  no_lunch_today: "No team lunch today.",
  no_event_today: "Nothing happening in the office today.",
  not_santa_season: "Secret Santa is a December thing.",
  already_gifted: "Your Secret Santa gift is already wrapped and given.",
  insufficient_funds: "Not enough balance for that.",
  try_again: "Something else changed at the same time. Try again.",
};

export const THEME_LABELS: Record<OfficeView["theme"], string> = {
  glass: "Glass tower",
  itpark: "IT park",
  heritage: "Heritage office",
  startup: "Startup loft",
};

/** What the shift line says: punched in, how, or what to do now. */
export function shiftLine(v: Pick<OfficeView, "shift" | "employed">, now: number): string {
  if (!v.employed) return "No Job yet.";
  const s = v.shift;
  if (!s) return "No shift right now.";
  if (s.punched === "on-time") return "Punched in on time today.";
  if (s.punched === "late") return "Punched in late today. The manager noticed.";
  if (s.punched === "wfh") return "Working from home today.";
  return now <= s.lateAt ? "Shift on: punch in at the office before you're late." : "You're late. Punch in anyway.";
}

/** The Manager chip's text, for the Work app's top bar. */
export function chipLabel(v: Pick<OfficeView, "manager">): string {
  return `${v.manager.emoji} Manager: ${v.manager.label}`;
}

/** Sends a POST; shows the line or the error as a toast; returns the new view, or null. */
export async function officePost(path: string, body?: unknown): Promise<OfficeView | null> {
  const res = await apiFetch(`/api/office${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as OfficeView & { error?: string; line?: string };
  if (!res.ok) {
    toast(ERRORS[data.error ?? ""] ?? "That didn't work.", "pink", "!");
    return null;
  }
  if (data.line) toast(data.line, "green", "💼");
  return data;
}

export async function loadOffice(): Promise<OfficeView | null> {
  const res = await apiFetch("/api/office");
  return res.ok ? ((await res.json()) as OfficeView) : null;
}

/** The manager's mood as a small chip; tapping it opens office life. */
export function ManagerChip({ view, onOpen }: { view: OfficeView | null; onOpen: () => void }) {
  if (!view?.employed) return null;
  return (
    <button type="button" class="office-chip" data-mood={view.manager.mood} onClick={onOpen}>
      {chipLabel(view)}
    </button>
  );
}

/**
 * Office life: the manager's mood, today's shift (punch in at the office, or WFH from home), the
 * appraisal season, Friday's team lunch, Secret Santa and today's office event.
 */
export function OfficeLife({ bridge, onClose }: { bridge: Bridge; onClose?: () => void }) {
  const [view, setView] = useState<OfficeView | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadOffice().then(setView);
  }, []);

  const act = async (path: string, body?: unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await officePost(path, body);
      if (next) {
        setView(next);
        bridge.emit("life:changed", undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!view) return <div class="office">Loading the office…</div>;
  if (!view.employed) return <div class="office work-muted">{ERRORS.no_job}</div>;
  const s = view.shift;
  return (
    <div class="office">
      <header class="work-bar">
        <h3>
          {view.company?.name} · {THEME_LABELS[view.theme]}
        </h3>
        {onClose && (
          <button type="button" onClick={onClose}>
            Inbox
          </button>
        )}
      </header>
      <meter class="office-meter" min={0} max={100} low={40} high={70} optimum={100} value={view.manager.mood}>
        {view.manager.mood}/100
      </meter>
      <p class="work-muted">
        {chipLabel(view)} ({view.manager.mood}/100){view.streak > 1 ? ` · ${view.streak} on-time days in a row` : ""}
      </p>

      <section class="office-card">
        <h4>Today</h4>
        <p>{shiftLine(view, Date.now())}</p>
        {s && !s.punched && (
          <div class="office-actions">
            <button type="button" disabled={busy || !view.here.atOffice} onClick={() => void act("/punch")}>
              Punch in
            </button>
            <button type="button" disabled={busy || !view.here.atHome} onClick={() => void act("/wfh")}>
              WFH from home
            </button>
          </div>
        )}
        <p class="work-muted">
          WFH this week: {view.wfh.used} of {view.wfh.allowance}. More than that and the manager starts asking for
          "camera on".
        </p>
      </section>

      {view.season === "self-review" && (
        <section class="office-card">
          <h4>Appraisal season: self-review</h4>
          {view.selfReview ? (
            <p>Submitted: you rated yourself {view.selfReview}/5. Letters come in April.</p>
          ) : (
            <>
              <p>Rate your year. Skip it and HR fills it in for you (not kindly).</p>
              <div class="office-actions">
                {[1, 2, 3, 4, 5].map((r) => (
                  <button key={r} type="button" disabled={busy} onClick={() => void act("/self-review", { rating: r })}>
                    {r}/5
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {view.letter && view.season === "letters" && (
        <section class="office-card">
          <h4>Appraisal letter</h4>
          <p>
            Rated {view.letter.rating}/5 ·{" "}
            {view.letter.hike > 0 ? `hike ${Math.round(view.letter.hike * 100)}%` : "no hike"} · new CTC{" "}
            {rupees(view.letter.newCtc)}
            {view.letter.promotedTo ? ` · promoted to ${view.letter.title}!` : ""}
          </p>
          <p class="work-muted">{view.letter.drama}</p>
        </section>
      )}

      {view.event && (
        <section class="office-card">
          <h4>{view.event.title}</h4>
          <p>{view.event.line}</p>
          {view.event.answered ? (
            <p class="work-muted">Done.</p>
          ) : (
            <div class="office-actions">
              {view.event.choices.map((c) => (
                <button key={c.id} type="button" disabled={busy} onClick={() => void act("/event", { choice: c.id })}>
                  {c.label}
                  {c.cost > 0 ? ` (${rupees(c.cost)})` : ""}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {view.lunch && (
        <section class="office-card">
          <h4>Friday team lunch</h4>
          <p>
            {view.lunch.name}. Your share: {rupees(view.lunch.share)}.
          </p>
          {view.lunch.answered ? (
            <p class="work-muted">Answered for this week.</p>
          ) : (
            <div class="office-actions">
              <button type="button" disabled={busy} onClick={() => void act("/lunch", { go: true })}>
                Go and split the bill
              </button>
              <button type="button" disabled={busy} onClick={() => void act("/lunch", { go: false })}>
                Skip (tiffin hai)
              </button>
            </div>
          )}
        </section>
      )}

      {view.santa && (
        <section class="office-card">
          <h4>Secret Santa (budget {rupees(view.santa.budget)})</h4>
          {view.santa.done ? (
            <p>You got: {view.santa.done.got}</p>
          ) : (
            <ul class="office-gifts">
              {view.santa.options.map((g) => (
                <li key={g.id}>
                  <button type="button" disabled={busy} onClick={() => void act("/santa", { itemId: g.id })}>
                    {g.emoji} {g.name} · {rupees(g.price)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
