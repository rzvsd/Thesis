## Try 0 (baseline)
harness:verifier · 2026-12-28 22:04 UTC · branch detached worktree /tmp/thesis-old · HEAD 133a0fc6 · changed: harness/PRD.md harness/PROGRESS.md harness/TASKS.md harness/archive.md (no code)

Scratch script on the sample data; its text is in `try-0-probe-script.log`. All results are in `try-0-probe.log`, by row number.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-09: Apple 2025 is judged on the growth line set with the numbers up to 2024 | `derive` on Apple 2015 to 2025, and to 2024 | fail | row 1: expected 9.1% (the old rule on the years up to 2024) / saw 2.1% |
| A-09: the judged year's cash flow does not move its line | 30 billion more cash flow in 2025 | fail | row 2: expected 2.1% to stay / saw 2.1% -> 7.9% |
| A-09: `nextLines` holds the lines for the next year | keys of `derive()` | fail | row 3a: expected nextLines / saw no such key |
| A-09: Risks shows the next lines with the reason | Risks chapter of the Apple sample | fail | row 3b: expected lines for the next year / saw only the four lines of 2025 |
| The margin line is never below 0% | sample loss-maker | fail | row 4: expected 0% or more / saw -61.2%, and the test passes on it |
| A-11: a loss the year before is compared | made-up company: loss in 2024, profit in 2025, all figures there | fail | row 5: expected a comparison / saw "Not yet known: fiscal 2025 cannot be compared with the year before." |
| A-11: a missing figure is named | net profit of 2024 taken out | fail | row 6: expected "net profit" named / saw the same sentence, no figure named |
| A-12: the score is "Cash against debt" | sample loss-maker | fail | row 7: expected "Cash against debt" / saw "Financial health", 10 out of 10 |
| A-12: a company that burns cash shows the years its cash lasts next to the score | same | fail | row 7b: expected about 7.0 years at the score / saw "Cash and short-term investments exceed debt in FY2025." The 7.0 years stand only in the bottom line |
| A-12: no "Cash returned" score | same | fail | row 8: expected none / saw "Cash returned" |
| A-13: "all four tests pass" names the four and says debt is not one | Apple sample, all four pass | fail | row 9: expected that debt is not one of them / saw "All four tests pass on fiscal 2025 numbers." |
| The existing tests of the folder pass | `deno test _lib/reports/deep_dive_v2` | pass | `try-0-folder-tests.log`: `193 passed, 0 failed` |


## Try 1
harness:verifier · 2026-12-28 22:26 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 56 files under apps/, docs/, harness/, supabase/, plus new yardsticks.ts, financial.ts and their tests (uncommitted)

Own probes, script in `try-1-probe-script.log`.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-09: Apple 2024 and 2025 are judged on lines from the years before | `derive`, against main's rule on the years before | pass | `try-1-probe.log` rows 1, 1b: 2025 sales line 9.1% (was 2.1%), 2024 5.2%; margin 26.1% and 24.7% |
| A-09: no figure of the judged year moves its own line | the figures of 2025 times 0.3 and 3 | pass | row 2: none moved |
| A-09: `nextLines` and Risks with the reason | Apple sample | pass | row 3; "goes from 9.1% to 2.1% for the next year: with FY2025, free cash flow grew 6.1% a year" |
| Margin line never below 0% | loss-maker with a loss the year before, and 4,000 made-up companies | pass | row 5: line 0%, -10% does not pass; no case in `try-1-fuzz.log` |
| A-11: a loss the year before is compared | loss 2024, profit 2025 | pass | `try-1-headline.log`: "net profit went from −$200M to $100M, while sales rose 20.0%" |
| A-11: the missing figure is named | the same company, sales of 2025 (or 2024) missing | fail | `try-1-headline.log`: expected "the reports give no sales for fiscal 2025" / saw "the company counts its net profit in another way since fiscal 2024." 42 of 4,000 in `try-1-fuzz.log` |
| A-11: never "not yet known" with all figures there | sales of zero in 2024, a loss, then a profit | fail | expected a comparison / saw "the company counts its net profit in another way since fiscal 2024." 9 of 4,000 |
| A-12: "Cash against debt", the years of cash next to it, no "Cash returned" score | loss-makers | pass | "at the pace of FY2025 its cash lasts about 5.7 years", and "5 months". Row 8 in the log is a false match on the sentence "Cash returned to owners is not fully on record" |
| A-13: all four pass names the four and says debt is not one | company with 15.7 years of debt | pass | "All four tests pass on fiscal 2025 numbers, and debt is not one of them." |
| Tests of the folder | whole suite | pass | no failure in this folder; the one failure is in `_lib/sec`, see T-09 |

Notes: with fiscal 2024 missing, the next line says "sales grew 21.0% a year, after 21.0% a year before" (the same number twice). With no yearly numbers at all: expected "the latest fiscal year" / saw "the yearly numbers of fiscal -1 are not on record".


## Try 2
harness:verifier · 2026-12-28 22:34 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 57 files under apps/, docs/, harness/, supabase/, plus new financial.ts, yardsticks.ts, financial_test.ts and their tests (uncommitted)

Scripts: `try-2-fuzz-script.log` (new, 30,000 made-up companies, each reason checked against the figures that were put in); the probes of try 1 run again.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-09: Apple 2024 and 2025 on lines from the years before; no figure of the judged year moves its line; `nextLines` and Risks with the reason | probes of try 1 | pass | `try-2-probe.log` rows 1 to 3: 9.1% for 2025 (was 2.1%), 5.2% for 2024; margin 26.1% and 24.7%; "goes from 9.1% to 2.1% for the next year" |
| Margin line never below 0% | loss-maker, and the made-up companies | pass | row 5: line 0%, −10% does not pass; no case in `try-2-fuzz.log` |
| A-11: the defects of try 1 (loss, sales missing, zero sales, moved year, one year, no years) | made-up companies | pass | `try-2-headline.log`: all give a comparison or the true reason |
| A-11: no false reason in the Bottom line headline | 30,000 made-up companies, 7,884 "not yet known" | fail | `try-2-fuzz.log`: expected "the reports give no sales for fiscal 2025" or fiscal 2024 named as left out / saw "our number for sales in fiscal 2025 differs from the printed report, so we left it out." 218 cases, all of one kind |
| A-12: "Cash against debt", the years of cash next to it, no "Cash returned" score | loss-makers | pass | "at the pace of FY2025 its cash lasts about 5.7 years". Row 8 is the same false match as in try 1 |
| A-13: all four pass names the four and says debt is not one | company with heavy debt | pass | `try-2-probe.log`: "Debt is not one of them." |
| Tests of the folder | whole suite | pass | `../T-09/try-2-suite.log`: 1095 passed, 0 failed |

The false reason: the figure is missing in both years, the latest year was never reported, and the check against the printed report took it out of the year before. `missingFigure` (`chapters_c.ts`) then names the latest year. Same for net profit and earnings per share. Rare: it needs both at once.
Notes, not failures of a check: with no yearly numbers the question reads "from the the latest fiscal year level" (also in the old code). Sales of zero, then a year counted in another way: the headline compares the two ("sales went from $0 to $1.0B").
With a moved year end, the headline says the two years cannot be compared, while the next line says sales grew "over the years that can be compared" from the same two years.

## Try 3
harness:verifier · 2026-12-28 22:38 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 66 paths under apps/, docs/, harness/, supabase/ (uncommitted, same set of work as try 2)

Only the defect left from try 2. The same script (`try-2-fuzz-script.log`), and once more with another seed (777123).

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-11: `missingFigure` names the right year for a figure the number check left out | 30,000 made-up companies, same seed as try 2 | pass | `try-3-fuzz.log`: 7,884 "not yet known", 0 false reasons (was 218) |
| The same with other companies | 30,000 with seed 777123 | pass | `try-3-fuzz-seed2.log`: 7,901 "not yet known", 0 false reasons |
| Tests of the folder | `deno test --allow-env --allow-net=127.0.0.1 _lib/reports/deep_dive_v2` | pass | `try-3-tests.log`: 205 passed, 0 failed |

The whole server suite was not run again after this fix. Still there, as in try 2 and not a failure of a check: "from the the latest fiscal year level" when a company has no yearly numbers.
