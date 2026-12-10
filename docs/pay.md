# Pay, rent and the Leave Balance

How a CTC becomes In-hand, and when money moves. The code is in `src/shared/payroll.ts` (CTC to payslip), `src/shared/pay-day.ts` (month-end settlement) and `src/worker/check-in/catch-up.ts` (wiring). All money is whole rupees.

## Pay day without a cron

Pay day is the end of every game month, which is 00:00 UTC every real day. Nothing runs then ([ADR 0005](adr/0005-free-tier-only-hosting.md)). On the next `POST /api/check-in`, attendance is caught up first, then every game month that ended since the last settled one is settled in order:

1. In-hand is credited for a month the Job was held.
2. Rent is debited, Job or not.
3. One `payslips` row is stored per Player per game month. Its primary key makes settling idempotent, and the latest row is the cursor for the next pay day.

The bank balance update and the payslip rows go in one batch. The update only applies if the first month in the batch is not settled yet, so two racing Check-ins cannot pay twice. One Check-in settles at most 24 game months; anything older waits for the next Check-in, which keeps every request's writes small.

## From CTC to In-hand

Assumptions (simplified, but the shape of a real Indian payslip):

| Part         | Rule                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Variable pay | `variablePayPercent` of CTC (Company data). **Never paid in v0.1** (see below)                   |
| Fixed pay    | CTC minus variable pay                                                                           |
| Basic        | 40% of fixed pay                                                                                 |
| HRA          | 50% of basic (the metro rate; every NCR city counts)                                             |
| Employer PF  | 12% of basic, inside CTC, never in hand                                                          |
| Gross        | Fixed pay minus employer PF = basic + HRA + special allowance                                    |
| Employee PF  | 12% of the basic actually paid that month (no ₹15,000 wage ceiling; most IT employers ignore it) |
| Income tax   | New regime (below) on yearly gross minus the standard deduction, spread evenly as monthly TDS    |
| Unpaid days  | `monthly gross / days in the game month × unpaid days`                                           |
| Interns      | Stipend: no variable pay, no PF                                                                  |

Variable pay is withheld every month and shown on the payslip as "subject to company and individual performance". In v0.1 it is never paid out. That is the satire, and it keeps payroll free of yearly appraisal logic until performance exists.

In-hand = gross for the days employed − unpaid deduction − employee PF − TDS, never below zero. The joining month is pro-rated by the days employed. TDS is not recomputed for unpaid days. HRA exemption, 80C and similar deductions do not exist in the new regime, and there is no professional tax in Delhi, Haryana or Uttar Pradesh.

### Income tax: new regime, FY 2025-26

From the Finance Act 2025 (section 115BAC). **To verify** against the official source (https://www.incometax.gov.in/iec/foportal/). The numbers here were checked against secondary summaries (https://cleartax.in/s/income-tax-slabs, https://www.bajajfinserv.in/about-new-tax-slab), and the surcharge and marginal-relief rules come from memory.

| Taxable income       | Rate |
| -------------------- | ---- |
| Up to ₹4,00,000      | 0%   |
| ₹4,00,001-8,00,000   | 5%   |
| ₹8,00,001-12,00,000  | 10%  |
| ₹12,00,001-16,00,000 | 15%  |
| ₹16,00,001-20,00,000 | 20%  |
| ₹20,00,001-24,00,000 | 25%  |
| Above ₹24,00,000     | 30%  |

- Standard deduction: ₹75,000 for salaried people.
- Section 87A rebate: no tax up to ₹12,00,000 of taxable income (rebate up to ₹60,000). Just above that, marginal relief caps the tax at the income over ₹12,00,000. So a gross salary up to ₹12,75,000 pays no tax.
- Surcharge: 10% above ₹50 lakh, 15% above ₹1 crore, 25% above ₹2 crore (capped at 25% in the new regime), each with marginal relief.
- Health and education cess: 4% on tax plus surcharge.

## Rent

The single room charges rent at every month end, by city. These are rough 2025-26 rates for a basic room with a shared bathroom:

| City                                | Rent a month |
| ----------------------------------- | ------------ |
| Gurugram                            | ₹12,000      |
| Delhi, Noida                        | ₹9,000       |
| Greater Noida, Ghaziabad, Faridabad | ₹7,000       |

The month the Life starts is pro-rated. **The bank balance may go negative.** The game says so with a warning, and fares (which need the money up front) stop until pay day. A game month is one real day, so a Player with no Job goes broke within days.

## Leave Balance

When a Job starts, the Player gets the Company's yearly allowance (`leaveBalance` in `data/companies`). Missed workdays use it up in the order casual, earned, sick ([attendance](attendance.md)). On the first workday of each new game year (every 12 real days):

- casual and sick leave reset to the yearly allowance (unused days lapse);
- earned leave adds the yearly allowance and carries forward, up to two years' worth.

The laptop's Payslips app shows what is left beside the yearly allowance. `GET /api/pay` returns it with the last 12 payslips and the rent.
