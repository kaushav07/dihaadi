import { useEffect, useState } from "preact/hooks";
import type { LeaveBalance } from "../../shared/attendance";
import type { Payslip } from "../../shared/payroll";
import { apiFetch } from "../api";
import { formatMonthKey } from "./Jobs";

type PayslipView = {
  month: string;
  companyName: string | null;
  title: string | null;
  payslip: Payslip | null;
  inHand: number;
  rent: number;
  balanceAfter: number;
};

type PayView = {
  bankBalance: number;
  rent: number;
  leased: boolean;
  leave: { yearly: LeaveBalance; left: LeaveBalance } | null;
  payslips: PayslipView[];
};

const rupees = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;

/** The Payslips app on the laptop: the bank balance, Leave Balance and each month's payslip. */
export function Payslips() {
  const [pay, setPay] = useState<PayView | null | undefined>(undefined);
  const [open, setOpen] = useState(0);

  useEffect(() => {
    apiFetch("/api/pay")
      .then(async (r) => setPay(r.ok ? ((await r.json()) as PayView) : null))
      .catch(() => setPay(null));
  }, []);

  if (pay === undefined) return <p>Loading…</p>;
  if (pay === null) return <p>Start a Life first. Payslips need a payee.</p>;
  const slip = pay.payslips[open];
  return (
    <div class="pay">
      <p class={pay.bankBalance < 0 ? "pay-balance pay-negative" : "pay-balance"}>
        Bank balance: {rupees(pay.bankBalance)}
        {pay.bankBalance < 0 && <span> (overdraft. The landlord has your number and your mother's.)</span>}
      </p>
      <p class="pay-note">
        {pay.leased ? "Rent" : "Room rent"}: {rupees(pay.rent)} a game month, due at month end.
      </p>
      {pay.leave ? (
        <table class="pay-table">
          <caption>Leave Balance</caption>
          <thead>
            <tr>
              <th />
              <th>Casual</th>
              <th>Earned</th>
              <th>Sick</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Left</th>
              <td>{pay.leave.left.casual}</td>
              <td>{pay.leave.left.earned}</td>
              <td>{pay.leave.left.sick}</td>
            </tr>
            <tr>
              <th>Per year</th>
              <td>{pay.leave.yearly.casual}</td>
              <td>{pay.leave.yearly.earned}</td>
              <td>{pay.leave.yearly.sick}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p class="pay-note">No Job, no Leave Balance. Every day is a holiday, unpaid.</p>
      )}
      {pay.payslips.length === 0 ? (
        <p class="pay-note">No payslips yet. Pay day is the end of each game month.</p>
      ) : (
        <>
          <nav class="pay-months">
            {pay.payslips.map((p, i) => (
              <button type="button" key={p.month} aria-current={i === open} onClick={() => setOpen(i)}>
                {formatMonthKey(p.month)}
              </button>
            ))}
          </nav>
          {slip && <PayslipTable slip={slip} />}
        </>
      )}
    </div>
  );
}

function PayslipTable({ slip }: { slip: PayslipView }) {
  const p = slip.payslip;
  return (
    <table class="pay-table">
      <caption>
        Payslip {formatMonthKey(slip.month)}
        {slip.companyName ? ` · ${slip.title} at ${slip.companyName}` : " · no Job"}
      </caption>
      <tbody>
        {p && (
          <>
            <Row label="CTC (yearly)" value={p.ctc} />
            <Row label="Gross (monthly)" value={p.gross} />
            {p.employedDays < p.daysInMonth && (
              <Row label={`Earned (${p.employedDays} of ${p.daysInMonth} days)`} value={p.earned} />
            )}
            <Row label={`Unpaid days (${p.unpaidDays})`} value={-p.unpaidDeduction} />
            <Row label="PF (12% of basic)" value={-p.pf} />
            <Row label="Income tax (TDS)" value={-p.tax} />
            <Row label="Variable pay (withheld, subject to performance)" value={p.variableWithheld} muted />
          </>
        )}
        <Row label="In-hand" value={slip.inHand} strong />
        <Row label="Rent" value={-slip.rent} />
        <Row label="Balance after" value={slip.balanceAfter} strong />
      </tbody>
    </table>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: number; strong?: boolean; muted?: boolean }) {
  return (
    <tr class={strong ? "pay-strong" : muted ? "pay-muted" : undefined}>
      <th>{label}</th>
      <td>{rupees(value)}</td>
    </tr>
  );
}
