# Check-in and attendance

How Dihaadi decides which workdays a Player was present for, without a server running while they are away ([ADR 0003](adr/0003-shared-world-clock.md), [ADR 0005](adr/0005-free-tier-only-hosting.md)).

## Real days are IST dates

A Check-in counts per **real day**, and a real day is a calendar date in India Standard Time (UTC+05:30). Dihaadi is India-first, so "today" should match the Player's today. IST has no daylight saving, so every real day is exactly 24 hours, from 18:30 UTC to 18:30 UTC.

This does not line up with the World Clock, whose game months turn at 00:00 UTC (05:30 IST). One game month therefore spans two real days: roughly game days 1-24 fall on one IST date and the rest on the next.

A workday belongs to the real day its shift **starts** on. A night shift starting at 21:30 on a Friday is Friday's workday, wherever it ends.

## Check-in

The client calls `POST /api/check-in` when the game opens, when the tab becomes visible again, when a Life starts and when a panel closes (so a Job taken today is covered). The first call on a real day inserts one `check_ins` row; later calls that day insert nothing. A Player with no Life gets `404 no_life`.

## Catch-up

Each call resolves every workday of the current Job whose shift started between the saved cursor (`attendance.processed_until`, first set to the Job's start) and now, in order:

1. Its real day has a Check-in: **present**, with any unplayed work done at an average level.
2. Otherwise it uses the Leave Balance: **casual first, then earned, then sick**. Sick goes last because it is the one HR asks a certificate for.
3. With no leave left, it is **unpaid** (deducted from salary on pay day, see [pay](pay.md)).

A Player with no Job loses nothing.

Workdays come from the Job's Work Schedule snapshot (`src/shared/attendance.ts`):

- Fixed week-offs skip the listed weekdays.
- Rotational week-offs give `offDaysPerWeek` consecutive days off each Monday-based week. The first off day moves one weekday later every week, offset per Player (`rosterSeed`) so a Company's Players are not all off together.
- With `shiftRotation: "weekly"` the Player moves to the next shift every Monday.

The starting Leave Balance is the Company's yearly allowance, taken when the Job starts; it accrues again each game year ([pay](pay.md)).

## What is stored

Only totals and a cursor, written in one batch:

- `check_ins`: one row per Player per real day they opened the game.
- `attendance`: one row per Player: the cursor, the Job it belongs to, and the leave left.
- `attendance_months`: per Player per game month, counts of present, casual, earned, sick and unpaid workdays. New counts are added to the existing row.

A call that finds no new workdays writes nothing except the day's first Check-in. A Player back after `n` real days costs about `n + 2` rows written.

## For other features

`src/shared/attendance.ts` is pure and shared. `workdaysBetween(schedule, from, to, rosterSeed(playerId))` lists a Job's workdays with the real day each belongs to, and `isPresent(workday, checkInDays)` says whether the Player was there; Work Items (#20) can use them to know which workdays need work.
