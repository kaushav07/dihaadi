# One shared World Clock at 1 real day = 1 game month

Because Players must be able to meet in the same place and work at the same Company, everyone lives on one World Clock that no one can pause or fast-forward. It runs at 1 real day = 1 game month, so Intern to CEO (about 40 game years) is a long climb of roughly 1.3 real years, and a single game day passes in about 48 real minutes. Attendance is counted per real day through a Check-in, not per game workday, because at this speed one missed real day would otherwise cost about 22 workdays of leave or pay.

## Considered Options

- Exactly real time: rejected, as no Player would ever see a promotion.
- Each Player on their own clock with fast-forward: rejected, as Players could not share offices.

## Implementation

The clock lives in `src/shared/clock/` and is a pure function of the real UTC timestamp. The epoch is real 2027-01-01T00:00:00Z = game 2027-01-01 00:00. Each real day is exactly one game month, whatever its length, so a game day lasts 24h / days-in-month of real time (about 48 real minutes in a 30-day month, about 51 in February). Leap years follow the Gregorian rule. Clients add a measured `serverNow - clientNow` offset to their own clock to correct drift.
