import { useState } from "preact/hooks";
import { addGameMinutes } from "../../../shared/clock";
import { TRACK_PASS } from "../../../shared/rto";
import type { LicenceQuestion, VehicleKind } from "../../../shared/vehicle";
import { apiFetch } from "../../api";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { formatRupees } from "../../juice";
import { toast } from "../../toasts";
import { DrivingTrack } from "../quests/games/DrivingTrack";
import "../quests/Quests.css";

const KIND_LABEL: Record<VehicleKind, string> = { "two-wheeler": "Two-wheeler (MCWG)", car: "Car (LMV)" };
type Quiz = { kind: VehicleKind; fee: number; questions: Omit<LicenceQuestion, "answer">[] };

/**
 * The RTO in the Gaadi app: the learner's test (10 questions online), the 30-day wait, booking
 * a driving test slot, and the track test in the slot. A pass files the licence the Gaadi app
 * shows (and the checkpoint checks).
 */
export function RtoSection({
  bridge,
  held,
  onLicence,
}: {
  bridge: Bridge;
  held: readonly VehicleKind[];
  onLicence: () => void;
}) {
  const v = useEconomy();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [driving, setDriving] = useState<VehicleKind | null>(null);
  const [form, setForm] = useState({ rtoId: "sarai-kale-khan", inDays: 1, hour: 9 });
  const [busy, setBusy] = useState(false);
  if (!v) return null;
  const r = v.rto;

  async function run(path: string, body: unknown, ok: (view: Record<string, unknown>) => string, icon = "🪪") {
    setBusy(true);
    try {
      const res = await act(path, body);
      if (!res.ok) {
        toast(errorText(res.error), "pink", "⚠️");
        return null;
      }
      bridge.emit("life:changed", undefined);
      toast(ok(res.view), "green", icon);
      return res.view;
    } finally {
      setBusy(false);
    }
  }

  async function openQuiz(kind: VehicleKind) {
    const res = await apiFetch(`/api/economy/rto/ll/${kind}`);
    if (!res.ok) {
      toast(errorText("try_again"), "pink", "⚠️");
      return;
    }
    setQuiz((await res.json()) as Quiz);
    setAnswers({});
  }

  if (driving) {
    return (
      <section class="ub-confirm">
        <DrivingTrack
          kind={driving}
          seed={`${v.now}`}
          pass={TRACK_PASS}
          quit={() => setDriving(null)}
          finish={(score) => {
            setDriving(null);
            void run("/rto/test", { score }, (view) => {
              const t = view.test as { passed: boolean };
              if (t.passed) onLicence();
              return t.passed
                ? "PASS! Driving licence mil gaya. DigiLocker check karo."
                : "Fail. Agli baar, naya slot.";
            });
          }}
        />
      </section>
    );
  }

  if (quiz) {
    const answered = Object.keys(answers).length;
    return (
      <section class="ub-confirm">
        <h3>Learner's licence test: {KIND_LABEL[quiz.kind]}</h3>
        <p>
          Fees {formatRupees(quiz.fee)}. Das sawaal, chhe sahi chahiye. ({answered}/10)
        </p>
        {quiz.questions.map((q) => (
          <fieldset key={q.id} class="ub-actions">
            <legend>{q.text}</legend>
            {q.options.map((o, i) => (
              <button
                type="button"
                key={o}
                class={answers[q.id] === i ? "ub-book" : "ub-cancel"}
                aria-pressed={answers[q.id] === i}
                onClick={() => setAnswers({ ...answers, [q.id]: i })}
              >
                {o}
              </button>
            ))}
          </fieldset>
        ))}
        <div class="ub-actions">
          <button type="button" class="ub-cancel" disabled={busy} onClick={() => setQuiz(null)}>
            Back
          </button>
          <button
            type="button"
            class="ub-book"
            disabled={busy}
            onClick={async () => {
              const view = await run("/rto/ll", { kind: quiz.kind, answers }, (out) => {
                const l = out.learner as { passed: boolean; right: number };
                return l.passed
                  ? `Pass ${l.right}/10! Learner's licence mil gaya. 30 din baad slot.`
                  : `Fail ${l.right}/10. Kal phir.`;
              });
              if (view) setQuiz(null);
            }}
          >
            {busy ? "Checking…" : `Submit · ${formatRupees(quiz.fee)}`}
          </button>
        </div>
      </section>
    );
  }

  const missing = (["two-wheeler", "car"] as const).filter((k) => !held.includes(k));
  const slot = r.slot;
  const now = Date.now();
  const slotOpen = slot !== null && now >= slot.at && now < addGameMinutes(slot.at, 120);
  return (
    <section class="ub-confirm">
      <h3>RTO</h3>
      <p class="ub-wait">
        Learner's {formatRupees(r.fees.learner)} → {r.waitDays} din → driving test {formatRupees(r.fees.driving)}. Bina
        licence ke chalaya toh challan.
      </p>
      {slot && (
        <div class="ub-actions">
          <span>
            Slot: {slot.rtoName}, {KIND_LABEL[slot.kind]}
          </span>
          <button type="button" class="ub-book" disabled={!slotOpen || busy} onClick={() => setDriving(slot.kind)}>
            {slotOpen ? "Track test do" : "Slot ke time aana"}
          </button>
        </div>
      )}
      {missing.map((kind) => {
        const ll = r.learners.find((l) => l.kind === kind);
        const status = ll?.status ?? "none";
        return (
          <div key={kind} class="ub-actions">
            <strong>{KIND_LABEL[kind]}</strong>
            {(status === "none" || status === "expired") && (
              <button type="button" class="ub-cancel" disabled={busy} onClick={() => void openQuiz(kind)}>
                {status === "expired" ? "LL expire: naya test" : "Learner's test"} · {formatRupees(r.fees.learner)}
              </button>
            )}
            {status === "waiting" && <span>LL hai. Driving test {ll?.readyIn} din baad.</span>}
            {status === "ready" && !slot && (
              <>
                <select
                  aria-label="RTO"
                  value={form.rtoId}
                  onChange={(e) => setForm({ ...form, rtoId: (e.target as HTMLSelectElement).value })}
                >
                  {r.rtos.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Day"
                  value={form.inDays}
                  onChange={(e) => setForm({ ...form, inDays: Number((e.target as HTMLSelectElement).value) })}
                >
                  {Array.from({ length: r.bookAhead }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d === 1 ? "Kal" : `${d} din baad`}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Time"
                  value={form.hour}
                  onChange={(e) => setForm({ ...form, hour: Number((e.target as HTMLSelectElement).value) })}
                >
                  {r.slotHours.map((h) => (
                    <option key={h} value={h}>
                      {h}:00
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  class="ub-book"
                  disabled={busy}
                  onClick={() =>
                    void run("/rto/book", { kind, ...form }, () => "Slot book ho gaya. Time pe pahunchna.")
                  }
                >
                  Book · {formatRupees(r.fees.driving)}
                </button>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
