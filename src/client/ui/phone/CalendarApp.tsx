import { useEffect, useState } from "preact/hooks";
import { daysInMonth, realToGame, weekdayOf } from "../../../shared/clock";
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

/** Calendar and Clock: the World Clock month, today, and the one day that matters (pay day, rent day). */
export function CalendarApp() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 2_000);
    return () => clearInterval(id);
  }, []);

  const t = realToGame(now);
  const last = daysInMonth(t.year, t.month);
  const daysLeft = last - t.day;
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
