import { useEffect, useState } from "preact/hooks";
import type { CheckInSummary } from "../../shared/attendance";
import { apiFetch } from "../api";
import type { Bridge } from "../bridge";
import { toast } from "../toasts";
import { formatMonthKey } from "./Jobs";
import { Panel } from "./Panel";

const rupees = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Whether a summary has anything worth a "While you were away" screen. */
export function worthShowing(s: CheckInSummary): boolean {
  if (s.settled.length > 0) return true;
  if (!s.firstToday || s.lastVisit === null) return false;
  if (!s.job) return s.daysAway > 0;
  const r = s.job.resolved;
  return r.present + r.casual + r.sick + r.earned + r.unpaid > 0;
}

/**
 * Checks the Player in when the game opens (and again when the tab comes back, a Life starts or a
 * panel closes, so a Job taken today is covered), then shows what happened while they were away.
 * Repeat calls on the same real day are cheap: the server writes nothing new.
 */
export function CheckIn({ bridge }: { bridge: Bridge }) {
  const [summary, setSummary] = useState<CheckInSummary | null>(null);

  useEffect(() => {
    let busy = false;
    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await apiFetch("/api/check-in", { method: "POST" });
        if (!res.ok) return;
        const s = (await res.json()) as CheckInSummary;
        if (worthShowing(s)) setSummary(s);
        // Pay day, rent or anything else check-in settles may have changed the bank balance, and
        // the first read of the Life can race this one: read it again so the HUD is never stale.
        bridge.emit("life:changed", undefined);
        for (const m of s.settled) {
          if (m.inHand > 0) toast(`Salary aaya! ${rupees(m.inHand)} in hand`, "green", "₹");
          if (m.rent > 0) toast(`Rent paid: ${rupees(m.rent)}`, "pink", "🏠");
        }
      } finally {
        busy = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void run().catch(() => {});
    };
    void run().catch(() => {});
    document.addEventListener("visibilitychange", onVisible);
    const offStarted = bridge.on("life:started", () => void run().catch(() => {}));
    const offClosed = bridge.on("panel:closed", () => void run().catch(() => {}));
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      offStarted();
      offClosed();
    };
  }, [bridge]);

  if (!summary) return null;
  return (
    <Panel title="While you were away" onClose={() => setSummary(null)}>
      <AwaySummary summary={summary} />
    </Panel>
  );
}

function AwaySummary({ summary }: { summary: CheckInSummary }) {
  const { job } = summary;
  return (
    <div class="away">
      {summary.daysAway > 0 && (
        <p>
          Last seen {summary.lastVisit}. You were gone {plural(summary.daysAway, "real day")}, which is{" "}
          {plural(summary.daysAway, "game month")}.
        </p>
      )}
      {!job && summary.daysAway > 0 && <p>No Job, so nothing was lost. Nobody noticed. Nobody ever does.</p>}
      {job && Object.values(job.resolved).some((n) => n > 0) && (
        <>
          <p>
            {job.title} at {job.companyName}:
          </p>
          <ul class="away-list">
            <li>{plural(job.resolved.present, "workday")} present (work done at an average level, as is tradition)</li>
            {job.resolved.casual > 0 && <li>{plural(job.resolved.casual, "casual leave")} used</li>}
            {job.resolved.earned > 0 && <li>{plural(job.resolved.earned, "earned leave")} used</li>}
            {job.resolved.sick > 0 && <li>{plural(job.resolved.sick, "sick leave")} used (HR wants a certificate)</li>}
            {job.resolved.unpaid > 0 && (
              <li class="away-unpaid">{plural(job.resolved.unpaid, "unpaid day")}: this will show on your payslip</li>
            )}
          </ul>
          <p class="away-balance">
            Leave Balance left: {job.leaveBalance.casual} casual, {job.leaveBalance.earned} earned,{" "}
            {job.leaveBalance.sick} sick
          </p>
        </>
      )}
      {summary.settled.length > 0 && (
        <>
          <p>Month end came and went:</p>
          <ul class="away-list">
            {summary.settled.map((s) => (
              <li key={s.month}>
                {formatMonthKey(s.month)}: In-hand {rupees(s.inHand)}, rent {rupees(s.rent)}
              </li>
            ))}
          </ul>
          <p class={summary.bankBalance < 0 ? "away-unpaid" : undefined}>
            Bank balance: {rupees(summary.bankBalance)}
            {summary.bankBalance < 0 && ". Overdrawn. Even the metro card is judging you."}
          </p>
          <p class="away-balance">Payslips are in Paisa.</p>
        </>
      )}
    </div>
  );
}
