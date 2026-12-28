## Try 0 (baseline)
harness:verifier · 2026-12-28 22:04 UTC · branch detached worktree /tmp/thesis-old · HEAD 133a0fc6 · changed: harness/PRD.md harness/PROGRESS.md harness/TASKS.md harness/archive.md (no code)

Scratch script; its text is in `try-0-probe-script.log`. Row numbers point to `try-0-probe.log`. The bank is `sampleBankPack` (SIC 6021).

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-10: the bank report has no health score | `derive` | fail | row 1: expected none / saw "Financial health: 0", "Cash returned: 10" |
| A-10: no model, no price range | `derive` and the page | fail | row 2: expected none / saw bear 24.61, base 41.38, bull 62.08 dollars |
| A-10: no debt or cash flow figure | the page | fail | row 3: expected none / saw 44 texts, such as "net debt $130.0B a year earlier" |
| A-10: no "not on record" for them, sample bank as it is | the page | pass | row 4a: none, because the sample has all figures and the page shows them |
| A-10: the same, bank without debt and equipment spending figures | the page | fail | row 4b: expected none / saw "Cash and debt are not both on record for the latest year." |
| A-10: the reason once in each place it matters | the page | fail | row 5: expected a reason / saw none |
| UnitedHealth, Visa and an asset manager are not touched | grep | fail | `try-0-grep.log`: expected a rule that tells banks from these / saw no rule on the kind of company, and no test |
| A-10: a bank's company score has no question on cash left, cash behind the profit or debt | `eightChecksFrom` on made-up figures | fail | row 6: expected those three left out / saw all 8 questions, and no input for the kind of company |
| A-10: a bank Deep Dive cannot be bought while sales are open | `notOffered` and POST /jobs with the test fakes, JPM | fail | row 7: expected refused, 403 / saw "may be offered" and 402 payment_required |
| Free running works as now | POST /jobs, sales off | pass | row 8: 202 |
| A-14: a saved table compares old and new over the stored real companies | file search | fail | `try-0-grep.log`: expected a table / saw none |
| The whole Deno suite passes | not run, as asked | unproven | only the `deep_dive_v2` folder was run: `../T-08/try-0-folder-tests.log`, `193 passed, 0 failed` |


## Try 1
harness:verifier · 2026-12-28 22:26 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 56 files under apps/, docs/, harness/, supabase/, plus new yardsticks.ts, financial.ts and their tests (uncommitted)

Own probes, script in `try-1-probe-script.log`.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-10: bank report without health score, model, price range, debt or cash flow figures | sample bank, the same bank without debt, capex, cash and margin, a quarter, a bad year; page text read | pass | `bank-report.html` (188 KB), `try-1-probe.log` rows 1, 2, `try-1-bank-states.log` |
| A-10: no "not on record" for them, and the reason where it matters | the same | pass | only gross profit, EPS and margin are named as missing; the reason stands in Financials, Price & value, Risks, Bottom line and Sources |
| UnitedHealth 6324, Visa 7389, asset manager 6282 are not touched | kinds, report, sale | pass | rows 0, 3, 7: health score, Forecasts and debt stay; 402 as before |
| A-10: a bank's company score | `eightChecksFrom` | pass | row 6: three questions `asked: false`, 5 of 5 |
| A-10: sales open, a bank | POST /jobs, offer screen, new payment | pass | row 7: 403, 403, payment given back; nothing started |
| Sales closed, free running | POST /jobs | pass | row 8: 202 |
| A-14: old and new over the 42 stored companies | own script, and the author's again | pass | `try-1-old-and-new.log`: 36 ordinary companies, 395 of 395 years the same but for the two lines, scores 36 of 36; the table in `old-and-new.md` came out the same |
| The whole Deno suite passes | `deno test` once | fail | `try-1-suite.log`: `1089 passed, 1 failed, 53 ignored`; "numbers that reach the SEC's file weeks late": expected 7 / saw 8 |
| fmt, lint, check, tests of the jobs | as in AGENTS.md | pass | `69 passed, 0 failed` |

The failure comes from this change: `FIGURES_FIXED_AT` went to 2026-12-28T23:45Z and the test's own clock passes that moment. With main's value the file passes, 29 of 29.
Notes on the bank page: "Thesis valuation model on SEC figures" stands under Price & value, which uses no model; "The same rules for every company" stands above rules for a bank; "two pass and one cannot be checked and one is not used".
If the SEC cannot be read and there is no stored copy, the kind is not known and a bank can still be offered (row "not known": 402).


## Try 2
harness:verifier · 2026-12-28 22:34 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 57 files under apps/, docs/, harness/, supabase/, plus new financial.ts, yardsticks.ts, financial_test.ts and their tests (uncommitted)

Own probes: `try-2-gate-script.log` (new), and those of try 1 run again.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-10: bank report without health score, model, price range, debt or cash flow figures; the reason where it matters | sample bank, bare bank, a quarter, a bad year | pass | `try-2-bank-report.html`, `try-2-probe.log` rows 1, 2 |
| UnitedHealth 6324, Visa 7389, asset manager 6282 are not touched | kinds, report, sale | pass | rows 0, 3, 7 |
| A-10: a bank's company score | `eightChecksFrom` | pass | row 6: three questions `asked: false`, 5 of 5 |
| A-10: sales open, all five finance kinds | POST /jobs, offer, older year, a payment | pass | `try-2-gate.log`: 403, 403, 403, payment given back; 0 runs |
| Payment gate, kind not known | no row, row not read, database down; POST /jobs, offer | pass | `try-2-gate.log`: "unknown", 503 and 503, nobody is asked to pay; 0 runs. A payment already made is kept, as the test of the builder says |
| Sales closed, free running | POST /jobs, also with kind unknown | pass | 202 |
| Free block of a bank while on sale | the real route with made-up answers | pass | 0 questions for a bank and an insurer; 4 when not on sale, and for an ordinary company |
| A-14: old and new over the stored companies | `/tmp/fx/cmp.ts`, and the own script | pass | `try-2-cmp.log`: NO SIDE EFFECTS, table equal to `old-and-new.md`; `try-2-old-and-new.log`: 395 of 395 years, scores 36 of 36 |
| The whole Deno suite | `deno test` once | pass | `try-2-suite.log`: 1095 passed, 0 failed, 53 ignored |
| fmt, lint, check, tests of the jobs | as in AGENTS.md | pass | exit 0 three times; 69 passed, 0 failed |

Accepted by the builder's note, not judged: a stored pack without an industry code, and `FIGURES_FIXED_AT`. A company that was read and for which the SEC gives no code counts as ordinary, so it can be sold.
