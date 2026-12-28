# PRD — Thesis

## Goal
Before somebody buys a share, Thesis shows for free what looks good and what does not, and holds ready the strongest
argument against the company, with its sources. Finished means: a person sees this in the app for a company whose
answers are stored, every number and count is real, and no AI was needed.
The plan: https://claude.ai/artifact/1EzetEWU1gaSgJpR7UsnD2. The screens: https://claude.ai/artifact/JBRbc5DwtRWSMFQtC6aUFe.

**Extended 2026-12-28: a score, light or headline is true when read alone.** An experienced investor (a made-up customer) read
sample Deep Dives and found six places where the program worked and the reader was misled (findings 06 to 11).
Finished means: a warning light never goes off because its own line moved with the year it judges; a bank gets no score, test
or price range made for a shop; and every score and light says what it covers.

**Extended 2026-12-29 (owner):** the five findings of the "picky customer" are fixed: nobody leaves a Deep Dive with a
wrong idea although every number in it is right. Finished means: A-15 to A-19 pass and it is live.

## Users
- A person who likes a company and thinks about buying its share, on an Android phone, with no finance training.

## Out of scope
- What happened after the purchase (the Investment Autopsy: its own thread), alerts that follow a purchase, management promises, analyst forecasts.
- Turning the end of a report into one of your own checks with one tap (later).
- The question about how much growth is in the price: off until a lawyer says yes.
- Waits for a separate yes of the owner: AI texts, preparing reports ahead every day (a workflow file), opening sales.

## Acceptance checks
Each check must be provable. "How to prove" names a command, a screenshot saved to a file by a command, or a log.

| ID | Check | How to prove | Status |
|---|---|---|---|
| A-01 | We know for how many of 100 companies we find the largest customers, the risk pages of two years, and unsold goods or unpaid bills | Log of the workflow `rebuild-accuracy` and the table in `jobs/accuracy/BEFORE_YOU_BUY.md` | pass |
| A-02 | The owner has seen the three screens with a real company and said what he thinks | His verdict in `Decisions` | pass |
| A-03 | A question has a lock only when its answer is stored, also for a company where nothing is found | Deno tests of the free block | pass |
| A-04 | Every number and every "work done" count equals what the program did | Deno tests that compare each count with the stored check | pass |
| A-05 | A company without a strong argument gets an honest text | A test and a screenshot | pass |
| A-06 | Deep Dives people already have open as before | The existing tests stay green | pass |
| A-07 | No advice words such as "sell" or "avoid" in the new texts | A word check in the tests | pass |
| A-08 | Next to the strongest argument stands the evidence that weakens it, and what to look for in the next report | Tests of the chapter, and a screenshot | pass |
| A-09 | A year is judged on lines set only from the years before it; the lines for the next year stand apart, with the reason when one moves (06) | Deno tests, among them Apple 2024 and 2025 | pass |
| A-10 | A bank, lender, broker or insurer gets no health score, cash test, model or price range; the reason is given once in plain words; its company score leaves out the questions on debt and cash; its Deep Dive cannot be bought while sales are open (07) | Deno tests, app tests, a saved report | pass |
| A-11 | When a year cannot be compared, the headline names the figure that is missing, and never says so when the figures are there (08) | Deno tests | pass |
| A-12 | No score is named "Financial health" or "Cash returned"; a company that burns cash shows how long its cash lasts next to the score; each score says what it measures, the year and which end is good (09, 11) | Deno tests, a saved report | pass |
| A-13 | "All tests pass" and "No warning lights are on" say what the four tests look at, and that debt is not one of them (10) | Deno tests, app tests, a picture | pass |
| A-14 | For ordinary companies nothing else changed: old and new compared over the real companies we have stored | A saved comparison table | pass |
| A-15 | A Deep Dive opens in a Short version with the answer, what is good, what is worrying, the value estimate (DCF), the key numbers and a few charts, in at most 5 phone screens; the full report is one tap away, and the PDF stays full | Deno tests, a measured page, screenshots | pass (`harness/evidence/T-11`) |
| A-16 | A price that can be read in two ways is never guessed: the Deep Dive page and "What happened since I bought?" ask, and show no result until it is clear | Deno and app tests | pass (`harness/evidence/T-11`) |
| A-17 | The first line of a Deep Dive says what happened, then the limit; a test that passes does not read like a warning | Deno tests, a screenshot | pass (`harness/evidence/T-11`) |
| A-18 | A Deep Dive without a value estimate says so once and shows no empty chart; the buying screen says it before the payment | Deno and app tests, screenshots | pass (`harness/evidence/T-11`) |
| A-19 | Somebody with a Deep Dive reads that the same button leads to the newest results | App test, a screenshot | pass (`harness/evidence/T-12`) |

## Decisions
| Date | Decision | Why |
|---|---|---|
| 2026-12-27 | Build only the sceptic before buying; other ideas later | Owner |
| 2026-12-27 | Show only real work and real numbers | Owner |
| 2026-12-27 | Count over 100 companies | Owner: "100 este ok" |
| 2026-12-27 | Set up the harness with this goal and these tasks, build without AI, nothing paid, sales stay off: owner yes | Card in the project thread |
| 2026-12-27 | Add "evidence that would weaken the bearish argument" to the first version | Owner: "it keeps the report fair ... yes" |
| 2026-12-27 | Skip for now: AI texts for the sceptic, the price question, management promises, analyst forecasts | Owner: "rest we can skip for now", as the coordinator read it |
| 2026-12-27 | For free only how many warning lights are on, not which one | Owner: "No, only how many are on" (card) |
| 2026-12-27 | The Investment Autopsy is built in its own thread, with AI | Owner |
| 2026-12-27 | The three screens go in the app as shown on real app pictures | Owner: "Yes, put them in" (card) |
| 2026-12-28 | Extend the goal with findings 06 to 11 and build all of them as recommended: owner yes | Owner: "Yes start all points as per plan and as per your recomandation . Lets do testing afterwarss , avoid regression and do quality checks." |
| 2026-12-28 | Leave out what does not fit a bank instead of building a new model for banks | Owner's own wish in finding 07, and the plan he approved |
| 2026-12-28 | Build all five fixes, with a mandatory Short version that also holds the DCF, other important numbers and a few charts; full tests and quality checks: owner yes | Owner, in the project thread |

## Open questions
- None.
