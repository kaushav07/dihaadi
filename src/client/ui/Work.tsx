import { useEffect, useState } from "preact/hooks";
import { formatLevel } from "../../shared/skill-level";
import { formatGameDuration, gameMinutesBetween } from "../../shared/work/countdown";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { burst } from "../juice";
import { IN_CLASS } from "../net/in-class";
import { toast } from "../toasts";
import { formatGameTime } from "./Jobs";
import { loadOffice, ManagerChip, OfficeLife, type OfficeView } from "./OfficeLife";

type Urgency = "low" | "medium" | "high" | "critical";
type SkillView = { id: string; name: string; level: number; maxLevel: number };
type ItemView = {
  id: string;
  title: string;
  description: string;
  urgency: Urgency;
  arrivesAt: number;
  deadlineAt: number;
  status: "open" | "done" | "missed";
  skills: SkillView[];
  result: { approachId: string; quality: number; outcome: string; completedAt: number } | null;
};
type ApproachView = { id: string; label: string; hint: string };
type Inbox = { now: number; approaches: ApproachView[]; items: ItemView[] };
type Summary = { month: string; arrived: number; done: number; missed: number; open: number };
type Result = {
  quality: number;
  outcome: "great" | "ok" | "sloppy";
  line: string;
  gains: (SkillView & { gain: number })[];
  achievements: { id: string; name: string; description: string }[];
};

const URGENCY_RANK: Record<Urgency, number> = { critical: 3, high: 2, medium: 1, low: 0 };
// Every Role says these: a support desk closes tickets, it does not ship code.
const OUTCOME_TITLE = { great: "Done. Cleanly.", ok: "Done. Mostly.", sloppy: "Done. Allegedly." };
const ERRORS: Record<string, string> = {
  no_job: "You need a Job first. Look for one in LinkedOut.",
  no_life: "Create a Life first.",
  already_done: "You already did this one.",
  deadline_passed: "Too late: the deadline passed while you were thinking.",
  unknown_item: "That Work Item is not in your inbox.",
  in_class: IN_CLASS,
};

/**
 * Whether a refused completion means the item is gone from the open inbox (done, missed, unknown),
 * so the detail closes into a fresh inbox. Being in class is not: the item stays, and the reason with it.
 */
export function staleAfter(status: number, error: string | undefined): boolean {
  if (error === "in_class") return false;
  return status === 409 || status === 410 || status === 404;
}

/** Open items first (most urgent, then nearest deadline), then the missed and done ones. */
export function sortInbox(items: ItemView[]): ItemView[] {
  const group = (i: ItemView) => (i.status === "open" ? 0 : i.status === "missed" ? 1 : 2);
  return [...items].sort(
    (a, b) =>
      group(a) - group(b) ||
      (a.status === "open" ? URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency] : 0) ||
      (a.status === "open" ? a.deadlineAt - b.deadlineAt : b.deadlineAt - a.deadlineAt),
  );
}

/** The Work app on the laptop: an inbox of Work Items, each handled with one of a few approaches. */
export function Work({ bridge, office = false }: { bridge: Bridge; office?: boolean }) {
  const [showOffice, setShowOffice] = useState(office);
  const [officeView, setOfficeView] = useState<OfficeView | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [offset, setOffset] = useState(0);
  const [clock, setClock] = useState(Date.now());

  async function load() {
    setError(null);
    try {
      const [a, b] = await Promise.all([apiFetch("/api/work/items"), apiFetch("/api/work/summary")]);
      if (!a.ok) {
        const body = (await a.json().catch(() => ({}))) as { error?: string };
        setError(ERRORS[body.error ?? ""] ?? "Could not load your inbox.");
        return;
      }
      const data = (await a.json()) as Inbox;
      setInbox(data);
      setOffset(data.now - Date.now());
      setClock(Date.now());
      if (b.ok) setSummary((await b.json()) as Summary);
    } catch {
      setError("Could not load your inbox.");
    }
  }

  useEffect(() => {
    void load();
    void loadOffice()
      .then(setOfficeView)
      .catch(() => {});
  }, []);
  // Countdowns move with the World Clock, so repaint every few seconds; no request is made.
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 3000);
    return () => clearInterval(id);
  }, []);

  const now = clock + offset;
  const item = inbox?.items.find((i) => i.id === openId) ?? null;

  if (showOffice)
    return (
      <OfficeLife
        bridge={bridge}
        onClose={() => {
          setShowOffice(false);
          void loadOffice()
            .then(setOfficeView)
            .catch(() => {});
        }}
      />
    );

  // Not having a Job yet is where every Life starts, not an error: no red, nothing to retry.
  if (error === ERRORS.no_job) {
    return (
      <div class="work">
        <p class="work-muted">{error}</p>
      </div>
    );
  }
  if (error) {
    return (
      <div class="work">
        <p class="work-error">{error}</p>
        <button type="button" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }
  if (!inbox) return <div class="work">Loading your inbox…</div>;

  if (result && item) {
    return (
      <div class="work">
        <h3>{OUTCOME_TITLE[result.outcome]}</h3>
        <p class="work-quality" data-outcome={result.outcome}>
          Quality {result.quality}/100
        </p>
        <p class="work-line">{result.line}</p>
        <h4>Skills</h4>
        <ul class="work-list">
          {result.gains.map((g) => (
            <li key={g.id}>
              {g.name} +{g.gain.toFixed(2)}{" "}
              <span class="work-muted">
                (now level {formatLevel(g.level)} of {g.maxLevel})
              </span>
            </li>
          ))}
        </ul>
        {result.achievements.length > 0 && (
          <>
            <h4>Achievements</h4>
            <ul class="work-list">
              {result.achievements.map((a) => (
                <li key={a.id}>
                  <strong>{a.name}</strong> <span class="work-muted">{a.description}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setOpenId(null);
          }}
        >
          Back to inbox
        </button>
      </div>
    );
  }

  if (item) {
    return (
      <ItemDetail
        item={item}
        approaches={inbox.approaches}
        now={now}
        onBack={() => setOpenId(null)}
        onDone={(r) => {
          setResult(r);
          celebrate(r.outcome);
          bridge.emit("life:changed", undefined);
          void load();
        }}
        onStale={() => {
          setOpenId(null);
          void load();
        }}
      />
    );
  }

  return (
    <div class="work">
      <header class="work-bar">
        <h3>Inbox</h3>
        <ManagerChip view={officeView} onOpen={() => setShowOffice(true)} />
        <button type="button" onClick={() => void load()}>
          Refresh
        </button>
      </header>
      {summary && (
        <p class="work-muted">
          This game month: {summary.done} done, {summary.missed} missed, {summary.open} open.
        </p>
      )}
      {inbox.items.length === 0 && <p class="work-muted">Nothing yet. Work Items arrive during your working hours.</p>}
      <ul class="work-inbox">
        {sortInbox(inbox.items).map((i) => (
          <li key={i.id}>
            <button type="button" class="work-row" data-status={i.status} onClick={() => setOpenId(i.id)}>
              <span class="work-urgency" data-urgency={i.urgency}>
                {i.urgency}
              </span>
              <span class="work-title">{i.title}</span>
              <span class="work-due">{dueLabel(i, now)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function dueLabel(item: ItemView, now: number): string {
  if (item.status === "done") return "done";
  if (item.status === "missed") return "missed";
  return `${formatGameDuration(gameMinutesBetween(now, item.deadlineAt))} left`;
}

function ItemDetail(props: {
  item: ItemView;
  approaches: ApproachView[];
  now: number;
  onBack: () => void;
  onDone: (r: Result) => void;
  onStale: () => void;
}) {
  const { item, now } = props;
  const [approach, setApproach] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canWork = item.status === "open" && item.deadlineAt > now;

  async function submit() {
    if (!approach) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/work/items/${item.id}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approachId: approach }),
      });
      if (res.ok) return props.onDone((await res.json()) as Result);
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(ERRORS[body.error ?? ""] ?? "That did not work. Try again.");
      if (staleAfter(res.status, body.error)) props.onStale();
    } catch {
      setError("That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="work">
      <button type="button" onClick={props.onBack}>
        ← Inbox
      </button>
      <h3>
        {item.title}{" "}
        <span class="work-urgency" data-urgency={item.urgency}>
          {item.urgency}
        </span>
      </h3>
      <p>{item.description}</p>
      <p class="work-muted">
        Arrived {formatGameTime(item.arrivesAt)} · due {formatGameTime(item.deadlineAt)} · {dueLabel(item, now)}
      </p>
      <p class="work-muted">Skills: {item.skills.map((s) => `${s.name} ${formatLevel(s.level)}`).join(", ")}</p>
      {item.status === "done" && item.result && (
        <p>
          Done, quality {item.result.quality}/100 ({item.result.outcome}).
        </p>
      )}
      {item.status === "missed" && (
        <p class="work-error">The deadline passed. This one will be mentioned at your Appraisal.</p>
      )}
      {canWork && (
        <>
          <h4>How do you handle it?</h4>
          <div class="work-approaches">
            {props.approaches.map((a) => (
              <button
                key={a.id}
                type="button"
                class="work-approach"
                aria-pressed={approach === a.id}
                onClick={() => setApproach(a.id)}
              >
                <strong>{a.label}</strong>
                <span class="work-muted">{a.hint}</span>
              </button>
            ))}
          </div>
          {error && <p class="work-error">{error}</p>}
          <button type="button" disabled={!approach || busy} onClick={() => void submit()}>
            {busy ? "Working…" : "Do it"}
          </button>
        </>
      )}
    </div>
  );
}

/** The reward moment for a finished Work Item: confetti for great work, a toast either way. */
function celebrate(outcome: string) {
  if (outcome === "great") {
    burst({ x: innerWidth / 2, y: innerHeight / 2 }, 24);
    toast("Shabaash! Great work, Skills up", "green", "★");
  } else if (outcome === "ok") toast("Done. Manager says theek hai.", "gold", "✓");
  else toast("Done… sloppily. Hope nobody checks.", "pink", "!");
}
