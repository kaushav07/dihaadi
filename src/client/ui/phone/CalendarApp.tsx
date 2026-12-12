import { useEffect, useState } from "preact/hooks";
import { daysInMonth, realToGame, weekdayOf } from "../../../shared/clock";
import { friendById } from "../../../shared/social/friends";
import { type PlanStatus, planWhen } from "../../../shared/social/plans";
import { type FriendsState, fetchFriends } from "../../net/social";
import { phoneTime } from "./Phone";
import "./CalendarApp.css";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** A month as calendar rows, Monday first; null pads the days before the 1st and after the last. */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const lead = (weekdayOf(year, month, 1) + 6) % 7;
  const cells: (number | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth(year, month); d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

export type CalendarPlan = {
  planId: string;
  /** Day of the month, or null when the plan falls in another month. */
  day: number | null;
  /** "Sat 14 Mar" */
  date: string;
  /** "Saturday 16:00-22:00" */
  when: string;
  place: string;
  friend: string;
  status: Exclude<PlanStatus, "skipped">;
};

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The friends' weekend plans as Calendar entries, soonest first; plans over or skipped are dropped. */
export function calendarPlans(plans: FriendsState["plans"], year: number, month: number): CalendarPlan[] {
  return plans
    .filter(
      (p): p is typeof p & { status: CalendarPlan["status"] } =>
        (p.open || p.status === "done") && p.status !== "skipped",
    )
    .slice()
    .sort(
      (a, b) =>
        Date.UTC(a.date.year, a.date.month - 1, a.date.day) - Date.UTC(b.date.year, b.date.month - 1, b.date.day),
    )
    .map((p) => ({
      planId: p.planId,
      day: p.date.year === year && p.date.month === month ? p.date.day : null,
      date: `${SHORT_DAYS[weekdayOf(p.date.year, p.date.month, p.date.day)]} ${p.date.day} ${MONTHS[p.date.month - 1]?.slice(0, 3)}`,
      when: planWhen(p),
      place: p.placeName,
      friend: friendById(p.friend)?.name ?? p.friend,
      status: p.status,
    }));
}

/** Calendar and Clock: the World Clock month, today, and the one day that matters (pay day, rent day). */
export function CalendarApp() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 2_000);
    return () => clearInterval(id);
  }, []);
  const [plans, setPlans] = useState<FriendsState["plans"]>([]);
  useEffect(() => {
    let live = true;
    void fetchFriends().then((state) => {
      if (live && state) setPlans(state.plans);
    });
    return () => {
      live = false;
    };
  }, []);

  const t = realToGame(now);
  const last = daysInMonth(t.year, t.month);
  const daysLeft = last - t.day;
  const entries = calendarPlans(plans, t.year, t.month);
  const planDays = new Set(entries.map((e) => e.day));
  return (
    <div class="cal">
      <div class="cal-clock">
        <span class="cal-time">{phoneTime(now)}</span>
        <span class="cal-sub">
          World Clock · 1 real day = 1 game month
          <br />
          (time flies when you're underpaid)
        </span>
      </div>
      <h3 class="cal-month">
        {MONTHS[t.month - 1]} {t.year}
      </h3>
      <table class="cal-grid">
        <thead>
          <tr>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <th key={i}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(t.year, t.month).map((row, r) => (
            <tr key={r}>
              {row.map((d, c) => (
                <td
                  key={c}
                  class={d === t.day ? "cal-today" : d === last ? "cal-payday" : d && d < t.day ? "cal-past" : ""}
                >
                  {d ?? ""}
                  {d === last && (
                    <i role="img" aria-label="pay day">
                      💰
                    </i>
                  )}
                  {d !== null && d !== last && planDays.has(d) && (
                    <i role="img" aria-label="weekend plan">
                      🎈
                    </i>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul class="cal-events">
        <li>
          <b>💰 {last}</b> Salary in, rent out.{" "}
          {daysLeft === 0 ? "Today! Brace." : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to go.`}
        </li>
        {entries.map((e) => (
          <li key={e.planId} class={e.status === "done" ? "cal-plan cal-past" : "cal-plan"}>
            <b>🎈 {e.date}</b> {e.friend} ke saath, {e.place}
            <br />
            <small>
              {e.when}
              {e.status === "accepted"
                ? " · Pakka!"
                : e.status === "done"
                  ? " · Ho gaya ✓"
                  : " · Yaar app mein haan bolo"}
            </small>
          </li>
        ))}
        <li>
          <b>🎉 Fridays</b> Fun Friday (optional, mandatory)
        </li>
        <li>
          <b>📈 ???</b> Appraisal: "next cycle"
        </li>
      </ul>
    </div>
  );
}
