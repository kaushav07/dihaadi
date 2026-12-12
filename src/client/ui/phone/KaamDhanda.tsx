import { useEffect, useState } from "preact/hooks";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { fetchOpenings, type Opening } from "../../net/economy";
import { toast } from "../../toasts";
import { phoneDate, phoneTime } from "./Phone";
import "./Economy.css";

function lakh(n: number): string {
  return `₹${(n / 100_000).toFixed(1)} LPA`;
}

/** The interview: five questions, one try per opening per month. */
function Interview(props: { opening: Opening; onDone: (line: string) => void }) {
  const [answers, setAnswers] = useState<number[]>([]);
  const q = props.opening.questions[answers.length];
  async function submit(all: number[]) {
    const r = await act("/career/interview", { openingId: props.opening.id, answers: all });
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      props.onDone("");
      return;
    }
    const result = r.view.interview as { correct: number; offer: { ctc: number } | null; line: string };
    props.onDone(`${result.correct}/5. ${result.line}${result.offer ? ` Offer: ${lakh(result.offer.ctc)}.` : ""}`);
  }
  if (!q) return <p class="ec-muted">HR is "discussing internally"…</p>;
  return (
    <div class="ec-quiz">
      <small>
        Question {answers.length + 1} of {props.opening.questions.length} · {props.opening.companyName}
      </small>
      <strong>{q.q}</strong>
      {q.options.map((opt, i) => (
        <button
          key={opt}
          type="button"
          class="ec-ghost"
          onClick={() => {
            const next = [...answers, i];
            setAnswers(next);
            if (next.length === props.opening.questions.length) void submit(next);
          }}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

/**
 * KaamDhanda ("Har resume ka ek din aata hai"): your job and rung, the appraisal season, the
 * boss's latest, resigning with a notice period, and openings you can interview for.
 */
export function KaamDhanda({ bridge }: { bridge: Bridge }) {
  const v = useEconomy();
  const [openings, setOpenings] = useState<Opening[] | null>(null);
  const [quiz, setQuiz] = useState<Opening | null>(null);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => {
    void fetchOpenings().then(setOpenings);
  }, []);
  if (!v) return <p class="ec-muted">Refreshing your resume…</p>;
  const { job, notice, offer, boss, lastAppraisal, season } = v.career;

  async function run(path: string, body: unknown, ok: string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return null;
    }
    bridge.emit("life:changed", undefined);
    if (ok) toast(ok, "green", "💼");
    return r.view;
  }

  return (
    <div class="ec">
      <div class="ec-card ec-kd">
        <strong>KaamDhanda</strong>
        <small>Har resume ka ek din aata hai.</small>
      </div>

      <section class="ec-card">
        <h3>Your job</h3>
        {job ? (
          <>
            <p>
              <strong>{job.title}</strong> at {job.companyName}
            </p>
            <p class="ec-muted">
              Rung: {job.rung}
              {job.next ? ` → next: ${job.next}` : " (top of the ladder)"} · CTC {lakh(job.ctc)}
            </p>
            <ol class="ec-ladder">
              {["Intern", "Associate", "Senior", "Team Lead", "Manager"].map((r) => (
                <li key={r} class={r === job.rung ? "on" : ""}>
                  {r}
                </li>
              ))}
            </ol>
            {season === "self-review" && (
              <p class="ec-warn">
                Appraisal season! Self-review is open. Letters come out in April. Show up, ship good work.
              </p>
            )}
            {notice ? (
              <p class="ec-warn">
                Serving notice: last day {phoneDate(notice.endsAt)}, {phoneTime(notice.endsAt)}.
              </p>
            ) : (
              <button
                type="button"
                class="ec-ghost"
                onClick={() => {
                  if (confirm(`Resign? ${job.noticePeriodDays}-day notice period.`))
                    void run("/career/resign", {}, "Resignation sent. Notice period started.");
                }}
              >
                Resign ({job.noticePeriodDays}-day notice)
              </button>
            )}
          </>
        ) : (
          <p class="ec-muted">Between jobs. Interview below, or apply on LinkedOut.</p>
        )}
        {lastAppraisal && (
          <p>
            Last appraisal ({lastAppraisal.month}): <strong>{lastAppraisal.rating}/5</strong> · {lastAppraisal.label}
            {lastAppraisal.promotedTo ? ` · promoted to ${lastAppraisal.title}` : ""} · {lakh(lastAppraisal.oldCtc)} →{" "}
            {lakh(lastAppraisal.newCtc)}
          </p>
        )}
      </section>

      {boss && (
        <section class="ec-card ec-boss">
          <h3>{boss.boss} 😤</h3>
          <p>{boss.line}</p>
          {boss.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              class="ec-ghost"
              onClick={async () => {
                const after = await run("/career/boss", { choice: c.id }, "");
                if (after) toast(String(after.reply ?? c.reply), "blue", "💬");
              }}
            >
              {c.label}
            </button>
          ))}
        </section>
      )}

      {offer && (
        <section class="ec-card">
          <h3>Offer in hand</h3>
          <p>
            {offer.title} · {lakh(offer.ctc)}
          </p>
          <button
            type="button"
            onClick={() =>
              void run("/career/accept", {}, "Offer accepted! 🎉").then((done) => {
                // The interview's "Offer: …" line is settled now.
                if (done) setResult(null);
              })
            }
          >
            Accept {job && !notice ? "(resigns current job)" : ""}
          </button>
        </section>
      )}

      <section class="ec-card">
        <h3>Openings this month</h3>
        {result && <p class="ec-result">{result}</p>}
        {quiz ? (
          <Interview
            opening={quiz}
            onDone={(line) => {
              setQuiz(null);
              setResult(line || null);
              void fetchOpenings().then(setOpenings);
            }}
          />
        ) : (
          (openings ?? []).map((o) => (
            <article key={o.id} class="ec-option">
              <header>
                <strong>{o.title}</strong>
                {o.stretch && <span class="ec-tag">stretch</span>}
              </header>
              <small>
                {o.companyName} · {lakh(o.ctcMin)}–{lakh(o.ctcMax)} · {o.stretch ? "needs 4/5" : "needs 3/5"}
              </small>
              <button type="button" disabled={o.interviewed} onClick={() => setQuiz(o)}>
                {o.interviewed ? "Interviewed" : "Interview"}
              </button>
            </article>
          ))
        )}
        <p class="ec-muted">Score 3/5: +15% · 4/5: +25% · 5/5: +35% over your CTC (inside the band).</p>
      </section>
      <p class="ec-muted">CTC is yearly. In-hand is what PhonePaisa shows on pay day.</p>
    </div>
  );
}
