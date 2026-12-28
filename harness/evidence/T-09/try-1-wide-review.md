# T-08, T-09, T-10: try 1, wide review
Fresh reviewer · 2026-12-28 · branch claude/project-thread-8s1tps, uncommitted, against /tmp/thesis-old. No gradle, no network, no production.
Paths are under `supabase/functions/` unless they start with `apps/`, `docs/` or `harness/`. Dn = `_lib/reports/deep_dive_v2/`.

## Findings

### Blockers
1. **The headline invents a change of accounting.** `Dn/chapters_c.ts:230-245` (`missingFigure`), called from `:387`.
   A bank with a loss the year before, no sales on record for that year and no operating profit:
   expected "Not yet known: the reports give no sales for fiscal 2024" /
   saw "Not yet known: the company counts its net profit in another way since fiscal 2024."
   The same with sales of 0 the year before and a first profitable year (the sample loss-maker, changed).
   Cause: the first figure without a percentage is taken, and a percentage is also missing after a loss or after zero. Then no
   value is missing, and the code concludes "counted in another way" without looking at `recounted_since`. Against A-11.
2. **The headline says that numbers are not on record while the same page shows them.** `Dn/chapters_c.ts:235`.
   The Apple sample with its last year ending 27 Dec 2025 (a company that moved its fiscal year):
   expected words on the two years not being comparable /
   saw "Not yet known: the yearly numbers of fiscal 2024 are not on record", while the table in Financials has the FY2024 row.
   `d.prior` is also null when the two years end too far apart (`Dn/derive.ts:447`). Against A-11. Other sentences on this
   page made the same mistake before this change; the headline is new.

### Minor
3. **A line set with the judged year itself, and a made-up "a year before".** `Dn/derive.ts:517`, `Dn/yardsticks.ts:201`,
   `Dn/chapters_b.ts:749`. With no comparable year before (a gap, or a moved year end):
   expected no line for this year and no older growth / saw "Sales growth stays above 2.1%", "Fiscal 2025 was judged on lines set
   from the years before it" and "free cash flow grew 6.1% a year over five years, after 6.1% a year before". The base
   includes fiscal 2025. The test itself has no answer, so no light is wrong. A company with one year on record also reads
   "was judged", though nothing was.
4. **"Yes" without the figure it needs.** `Dn/chapters_c.ts:322`. Question: does profit per share grow faster than sales?
   Sales of the year before missing, loss per share the year before:
   expected "Not yet known: the reports give no sales for fiscal 2024" / saw "Yes in fiscal 2025: earnings per share went from
   −$0.30 to $7.47."
5. **The sales stop fails open.** `_lib/jobs/wiring.ts:114-123`, `_lib/jobs/number_check.ts:109` and `:153`. When the kind is not
   known (no stored row, `stress` missing, a database error): expected no sale, or "try again" / saw 402 `payment_required`, and
   `judgePayment` keeps the payment (run with the fakes, `financialKind` null). Sales are closed, so nobody is hit today.
6. **Once sales open, the free block still sells a bank.** `api/features/companies/before_buy.ts`,
   `apps/mobile/android/app/src/main/java/com/thesis/mobile/ui/screens/BeforeYouBuyBlock.kt` (read, not run).
   Expected no locked questions and no "See the answers" for a bank that is not sold / saw both, and the button ends in the 403.
   To be solved before sales open.
7. **Berkshire Hathaway loses its score, with a wrong reason.** `_lib/checks/eight.ts:125`,
   `apps/.../ui/copy/EightCopy.kt:14,32`. Before "3 of 4", now none (`old-and-new.md`). Expected that three questions are not asked
   of an insurer / saw "gives too few numbers. The score appears by itself once they are there".
8. **`FIGURES_FIXED_AT` must be later than the deploy.** `_lib/sec/company.ts:34` is 28 Dec 23:45 UTC; this review ran at 22:21.
   Expected that every copy made by the old server is read again / if the merge goes live after 23:45, copies that the old server
   makes between 23:45 and then keep the old lights. Set it again just before the merge.
9. **Brokers under code 6200 are ordinary companies.** `_lib/sec/financial.ts:17`. Expected StoneX (SNEX) as a broker, as D34 says /
   saw "ordinary" with a debt score of 10 (`old-and-new.md`). The code is shared with exchanges, so it may be the right choice, but
   D34 does not say it. The other way round, the code comment says 6211 holds "a few that manage money", while D34
   (`docs/rebuild/DECISIONS.md:825`) says asset managers stay ordinary.
10. **A stored fact pack without `sic` is judged as a shop.** `Dn/render.ts:104`. The sample bank without `sic`: expected no debt score
    and no model / saw "Cash against debt: 0" and a value range. The runner leaves `sic` out only when the SEC gives none
    (`apps/dexter-worker/src/fact-pack/build.ts:265`). `sic_description` is not used. Not known if such a stored report exists.
11. **Grammar for a bank with one year.** `Dn/story.ts:511`, `Dn/chapters_b.ts:691`. Expected one list / saw "None of the four tests
    pass, and three cannot be checked and one is not used for a bank."

## Checked and fine
- **Callers.** Every caller of `derive`, `eightChecksFrom`, `freePartFrom`, `previewOf` and `autopsyOf`. `_lib/sec/history.ts:66`
  passes no kind; it feeds the stored yearly history, which is meant to keep debt and cash.
- **Runner.** `jobs/` and `apps/dexter-worker` have no changed file and call none of these functions. The runner writes `sic`.
- **Payments, run with the fakes, all for a bank.** A kept payment starts the run (202), opens again (200), and can be used again
  after a failed run (202). An unpaid person gets 403, also when the report is stored. With sales off everybody gets it as before.
  After the rule change the paid one still opens.
- **Rendered and searched or read:** bank, insurer with a loss, loss-maker, one-year company, one-year bank, bank by quarter, moved
  fiscal year, first year with sales. The bank and the loss-maker were read in full, the others in large part. No render
  problems. In the yearly pages (not the one by quarter): no em dash, "NaN", "undefined", and no buy, sell, avoid or should. No dead chapter links
  and no debt or cash figure in the bank by quarter, also when the quarters hold them.
- **Old app, new server** (read): new fields are ignored, a question that is not asked shows "Not reported", 4 of 4 is a score.
- **New app, old server** (read): `kind` missing is null, `asked` missing is true, so the old texts appear.
- **Autopsy** (read): the app counts the signs it gets, so four signs read right. The AI text is made again when the facts change.
- **Docs:** `contract.md`, SPEC "as built" and `WORDS.md` match the code, apart from finding 9. "Financial health" is left only in
  the old `docs/deep-dive/mockup.html`.

## Not checked
The app was not built or run. No real company was read. The full Deno suite was not run, as asked.
