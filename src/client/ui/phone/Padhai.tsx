import { useEffect, useState } from "preact/hooks";
import { formatLevel } from "../../../shared/skill-level";
import type { Bridge } from "../../bridge";
import { formatRupees } from "../../juice";
import { cancelClass, enrolCourse, fetchLearning, type LearningView, selfStudy } from "../../net/api";
import { setNeeds } from "../../shop-state";
import { toast } from "../../toasts";
import { phoneTime } from "./Phone";
import "./Padhai.css";

const ERRORS: Record<string, string> = {
  not_at_institute: "Classes are in Laxmi Nagar. Take the Blue Line and walk past the photocopy shops.",
  closed: "Batch timings are 8 am to 9 pm. The peon has locked up.",
  busy: "You are already in a batch. One thing at a time.",
  too_advanced: "This course has nothing left to teach you. Work will.",
  insufficient_funds: "Fees short. 'EMI option also available' (it is not).",
  over_limit: "Card limit khatam. Pay by UPI.",
  no_card: "No Udhaar card yet.",
  in_transit: "You are on the move. Enrol when you get there.",
  not_at_home: "Self-study needs your laptop, and your laptop is at home.",
  too_tired: "Too tired to focus. Eat something or sleep first.",
  no_session: "The class is already over.",
};

/** "₹2,499 · 6 h · DSA 3 → 4" for a course card. */
export function courseLine(c: {
  fee: number;
  hours: number;
  skillName: string;
  level: number;
  gain: number;
  upTo: number;
}) {
  const to = Math.max(c.level, Math.min(c.upTo, c.level + c.gain));
  return `${formatRupees(c.fee)} · ${c.hours} h · ${c.skillName} ${formatLevel(c.level)} → ${formatLevel(to)}`;
}

/**
 * Padhai: the Toppers Factory coaching centre in Laxmi Nagar (short paid courses, a whole level,
 * only when you are there) and MeTube tutorials on the laptop at home (free, slower, tiring).
 * The server checks where the Player is, takes the fees and adds the level when the time is up.
 */
export function Padhai({ bridge }: { bridge: Bridge }) {
  const [view, setView] = useState<LearningView | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const v = await fetchLearning();
    setView(v);
    if (v?.learned) {
      const { skillName, from, to } = v.learned;
      toast(`Padhai done: ${skillName} ${formatLevel(from)} → ${formatLevel(to)}`, "green", "📚");
      bridge.emit("life:changed", undefined);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  // While a sitting runs, check back so it finishes on time.
  const endsAt = view?.session?.endsAt ?? null;
  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(id);
  }, [endsAt]);

  if (view === undefined) return <p class="phone-soon">Opening the brochure…</p>;
  if (view === null) return <p class="phone-soon">Could not load Padhai. Try again.</p>;

  async function run(start: () => ReturnType<typeof enrolCourse>, ok: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await start();
      if (!r.ok) {
        setError(ERRORS[r.error] ?? `Could not start (${r.error}).`);
        return;
      }
      if (r.needs) setNeeds(r.needs);
      bridge.emit("life:changed", undefined);
      toast(ok, "gold", "📚");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function leaveClass() {
    setBusy(true);
    setError(null);
    try {
      const r = await cancelClass();
      if (!r.ok) {
        setError(ERRORS[r.error] ?? `Could not leave (${r.error}).`);
        return;
      }
      toast("Class chhod di. Fees gayi, par ab aap free ho.", "pink", "🎒");
      await load();
    } finally {
      setBusy(false);
    }
  }

  const { institute, courses, selfStudy: self, session } = view;
  const canEnrol = institute.here && institute.openNow && !session;
  return (
    <div class="ph">
      {session && (
        <section class="ph-card ph-now">
          <strong>In progress: {session.name}</strong>
          <small>
            {session.skillName} · done at {phoneTime(session.endsAt)}
          </small>
          {session.kind === "course" && (
            <>
              <small>You are in class: work, gigs and travel wait till it ends.</small>
              <button type="button" class="ph-cancel" disabled={busy} onClick={() => void leaveClass()}>
                Class chhodo (no refund)
              </button>
            </>
          )}
        </section>
      )}
      <section class="ph-card">
        <h3>{institute.name}, Laxmi Nagar</h3>
        <small>{institute.tagline}</small>
        <p class="ph-where">
          {institute.here
            ? institute.openNow
              ? "You are here. Pick a batch."
              : `Batches ${institute.open}:00 to ${institute.close}:00. Come back then.`
            : "Courses are taught at the centre: go to Laxmi Nagar (Blue Line) to enrol."}
        </p>
        <ul class="ph-list">
          {courses.map((c) => (
            <li key={c.id} class="ph-item">
              <span class="ph-text">
                <strong>{c.name}</strong>
                <small>{courseLine(c)}</small>
                <small class="ph-pitch">{c.pitch}</small>
              </span>
              <button
                type="button"
                disabled={busy || !canEnrol || !c.canLearn || view.bankBalance < c.fee}
                onClick={() => void run(() => enrolCourse(c.id), `Enrolled: ${c.name}. Fees paid.`)}
              >
                {c.canLearn ? "Enrol" : "Done"}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section class="ph-card">
        <h3>{self.name} (free, on the laptop)</h3>
        <small>
          {self.hours} h a sitting · −{self.energy} Energy · +{self.gain} level, up to {self.upTo}
        </small>
        <p class="ph-where">
          {self.atHome ? `At home. Energy ${self.energyNow}.` : "Your laptop is at home: study there."}
        </p>
        <ul class="ph-list">
          {self.skills.map((s) => (
            <li key={s.skillId} class="ph-item">
              <span class="ph-text">
                <strong>{s.name}</strong>
                <small>Level {formatLevel(s.level)}</small>
              </span>
              <button
                type="button"
                disabled={busy || !self.atHome || !!session || !s.canLearn || self.energyNow < self.energy}
                onClick={() => void run(() => selfStudy(s.skillId), `Watching ${s.name} tutorials at 1.5x.`)}
              >
                {s.canLearn ? "Study" : "Done"}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {error && <p class="ph-error">{error}</p>}
    </div>
  );
}
