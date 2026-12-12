# QA play-test, 2026-12-12 (integrate/gaps-all + bubble/sign fix)

Vite dev server on :5197, local D1 migrated, dev-login players `QA Bcom`, `QA Zep`, `QA Cine`
(bcom/bca, Laxmi Nagar). API via curl plus browser checks in a preview tab. Where a check needed a
place or time the game takes minutes to reach, the local D1 file was edited directly (location,
job start, ATS decision time).

## Part 1: speech bubbles over shop signs
Finished the dead agent's diff: `clearOfSigns` (pure nudge, tested), `signs.ts` registry (tested),
`speechBubble` now does the HUD flip and then the sign nudge (the WIP conflicted with the HUD flip;
both kept), StreetScene registers labels and emblems.

## Bugs found and fixed
1. **Zeptoh basket of 6+ items: 500.** `bagInsert` built one `UNION ALL` term per item; D1 allows
   5 compound-select terms. Now one `VALUES` list. Test: full 8-item basket.
2. **Driving with 6-7 challans at once: same D1 error** in `vehicleStore.drive`. Same fix, test.
3. **Test DB was more lenient than D1.** `createTestDb` now sets `compoundSelect = 5` and
   `variableNumber = 100` like D1, so these fail in vitest (one cinema fixture chunked).
4. **Gig rental: paying the ₹180 scooter covered the ₹700 car** the same day (one `rental_day`).
   New column `rental_vehicle` (migration `0030_gig_rental_vehicle`), checked in `wheelsFor`
   and `payRental`. Test.
5. **Metro exit gate toast after a Namo Bharat QR ride** said "Kiraya ₹0 · card ₹N" (card never
   used) or nothing. `tapOutLine` now takes the entry media; QR reads like a token.
6. **Kaam app swallowed `in_class`**: the 409 closed the item detail, so the "in class" message was
   never seen. `staleAfter` keeps the item open for `in_class`. Test; checked in browser.

## Checked OK
- Gig: rent for the day (409 needs_vehicle, then rent, second go-online free), ride to pickup on
  the gig's wheels, pickup, ride to drop, deliver paid; cancel drops the gig, stars 480 to 477.
- Zwiggy with a full Jhola: 409 `bag_full`, the app maps it to its message.
- Pet dog +2 mood, feed cow +3, second pet same day 409 `no_lift` (client toasts only on a delta).
- Act quest (karol-bagh-cow): accept, act, `GET /quests` returns progress after reload; client
  store loads `progress` from it.
- Padhai: enrol shows "In progress ... Class chhodo"; gigs/online, work complete give `in_class`;
  leave class works; self-study does not block (by design).
- LinkedOut headline "Audit Analyst Trainee @ Delight & Touché" after joining.
- Jobs: postings the CV meets come first.
- Audit Analyst Trainee: ledger/stock-count items with audit approaches, completion scores.
- Cinema energy: 80 when booked, 70 just after the show; watching gives 82 (paused from the
  show start plus the film's lift); a second watch is 409 `already_watched`.

## Left open
- Jobs "by fit" only puts qualifying postings first; among the rest, a 1-level near miss (Audit
  Analyst Trainee for a bcom fresher) sits under lead roles needing 66 months. Ordering by gap
  would help.
- After cancelling a gig while online the offer is null until "Look again" (UI handles it).
- Migration number 0030 may clash with another branch's 0030.
