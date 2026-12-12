import { useState } from "preact/hooks";
import type { StudyMode, Track } from "../../../shared/economy/exams";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import "./Economy.css";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (m: number) => MONTHS[m - 1] ?? "";

const MODE_LABEL: Record<StudyMode, string> = {
  home: "Self-study at home",
  library: "Library seat",
  class: "Coaching class",
  mock: "Mock test (online)",
};

/** A short word on the prep score. */
export function prepWord(prep: number): string {
  if (prep >= 95) return "Topper material";
  if (prep >= 85) return "Serious contender";
  if (prep >= 65) return "Getting there";
  if (prep >= 35) return "Basics done";
  return "Just started";
}

/**
 * Taiyari: the UPSC and CAT tracks. Coaching in Old Rajinder Nagar, Mukherjee Nagar or Kalu
 * Sarai, a library seat, daily sittings that raise the prep score, the exam calendar and the
 * results. Hopeful by design: a miss keeps the prep.
 */
export function Taiyari({ bridge }: { bridge: Bridge }) {
  const [track, setTrack] = useState<Track>("upsc");
  const v = useEconomy();

  async function run(path: string, body: unknown, ok: (r: Record<string, unknown>) => string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok(r.view), "green", "📖");
  }

  if (!v) return <p class="phone-soon">Opening the syllabus…</p>;
  const ex = v.exams;
  const t = track === "upsc" ? ex.upsc : ex.cat;
  const institutes = ex.institutes.filter((i) => i.track === track);
  const enrolled = institutes.find((i) => i.id === t.institute);
  const modes: StudyMode[] = track === "upsc" ? ["home", "library", "class"] : ["home", "mock", "class"];
  const calendar =
    track === "upsc"
      ? `Forms ${month(ex.upsc.calendar.register[0])}–${month(ex.upsc.calendar.register.at(-1) ?? 4)} · prelims end of ${month(ex.upsc.calendar.prelims)} · mains ${month(ex.upsc.calendar.mains)} · interview ${month(ex.upsc.calendar.interview)}`
      : `Forms ${month(ex.cat.calendar.register[0])}–${month(ex.cat.calendar.register.at(-1) ?? 9)} · exam late ${month(ex.cat.calendar.exam)} · result ${month(ex.cat.calendar.result)}`;

  return (
    <div class="ec">
      <div class="ec-card ec-taiyari">
        <strong>{track === "upsc" ? "UPSC Civil Services" : "CAT (MBA entrance)"}</strong>
        <span class="ec-big">{Math.floor(t.prep)}/100</span>
        <small>{prepWord(t.prep)}</small>
        <div class="ec-meter">
          <span style={{ width: `${t.prep}%` }} />
        </div>
      </div>
      <nav class="ec-tabs">
        {(["upsc", "cat"] as const).map((id) => (
          <button key={id} type="button" class={track === id ? "on" : ""} onClick={() => setTrack(id)}>
            {id === "upsc" ? "UPSC" : "CAT"}
          </button>
        ))}
      </nav>

      <section class="ec-card">
        <h3>Today's study</h3>
        <p class="ec-muted">
          {t.today}/{ex.perDay} sittings today. Each takes game hours and Energy.
        </p>
        <ul class="ec-list">
          {modes.map((m) => {
            const s = ex.study[m];
            return (
              <li key={m} class="ec-row">
                <span class="ec-grow">
                  <strong>{MODE_LABEL[m]}</strong>
                  <small>
                    {s.hours} h · {s.energy} Energy · +{s.gain} prep{s.fee > 0 ? ` · ${formatRupees(s.fee)}` : ""}
                  </small>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void run("/exams/study", { track, mode: m }, (view) => {
                      const st = view.studied as { gained: number; mock: number | null } | undefined;
                      return st?.mock != null
                        ? `Mock done: about ${st.mock} percentile. +${st.gained} prep.`
                        : `Sitting started. +${st?.gained ?? 0} prep.`;
                    })
                  }
                >
                  Study
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section class="ec-card">
        <h3>Coaching</h3>
        {enrolled ? (
          <p>
            Enrolled at <strong>{enrolled.name}</strong>, {enrolled.where}. Classes there, 8 am to 9 pm.
          </p>
        ) : (
          <p class="ec-muted">Enrol in person at the institute (fees by UPI).</p>
        )}
        {!enrolled &&
          institutes.map((i) => (
            <div key={i.id} class="ec-row">
              <span class="ec-grow">
                <strong>{i.name}</strong>
                <small>
                  {i.where} · {formatRupees(i.fee)} · {i.tagline}
                </small>
              </span>
              <button
                type="button"
                disabled={!i.here}
                onClick={() => void run("/exams/enrol", { instituteId: i.id }, () => `Welcome to ${i.name}!`)}
              >
                Enrol
              </button>
            </div>
          ))}
      </section>

      {track === "upsc" && (
        <section class="ec-card">
          <h3>{ex.library.name}</h3>
          <p class="ec-muted">
            {formatRupees(ex.library.monthly)}/month, renews on the 1st. Old Rajinder Nagar and Mukherjee Nagar.
          </p>
          {ex.library.active ? (
            <button
              type="button"
              class="ec-ghost"
              onClick={() => void run("/exams/library/cancel", {}, () => "Seat given up.")}
            >
              Give up the seat
            </button>
          ) : (
            <button type="button" onClick={() => void run("/exams/library", {}, () => "Seat booked.")}>
              Book a seat
            </button>
          )}
        </section>
      )}

      <section class="ec-card">
        <h3>Exam calendar</h3>
        <p class="ec-muted">{calendar}</p>
        {t.attempt ? (
          <p>
            Registered for {t.attempt.year}
            {t.attempt.stage === "prelims"
              ? " · prelims cleared!"
              : t.attempt.stage === "mains"
                ? " · mains cleared!"
                : ""}
          </p>
        ) : (
          <button
            type="button"
            disabled={!t.canRegister}
            onClick={() => void run("/exams/register", { track }, () => "Form filled. All the best!")}
          >
            Fill the form ({formatRupees(t.fee)})
          </button>
        )}
        {track === "upsc" && (
          <p class="ec-muted">
            Attempts: {ex.upsc.attempts}/{ex.upsc.maxAttempts}
          </p>
        )}
        {track === "cat" && ex.cat.best !== null && (
          <p>
            Best percentile: <strong>{ex.cat.best}</strong>
            {ex.cat.tier ? " · MBA-track openings show in KaamDhanda" : ""}
          </p>
        )}
        {t.results.map((r) => (
          <p key={`${r.year}-${r.text.length}`} class={r.cleared ? "ec-result" : "ec-muted"}>
            {r.text}
          </p>
        ))}
      </section>
    </div>
  );
}
