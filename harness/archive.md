# Archive

# Moved from TASKS.md on 2026-12-28

## The part without AI

## T-01 Count over 100 companies
- status: done
- depends: —
- risk: normal
- owns: supabase/functions/_lib/before_buy/, jobs/accuracy/
- proves: A-01
- check: `deno test --allow-env jobs/accuracy supabase/functions/_lib/before_buy` passes, with tests for a report with
  named customer shares, one that says no customer is above 10%, one with neither, and risk pages with a table of
  contents. `jobs/accuracy/BEFORE_YOU_BUY.md` gives the counts over 100 companies and names the run whose log shows them.

## T-02 Mock-up of the three screens
- status: done
- depends: —
- risk: normal
- owns: harness/design/before-you-buy.md
- proves: A-02
- check: the brief names the mock-up and where each number comes from; the owner's verdict is in `Decisions`.

## T-03 Write the new rules down
- status: done
- depends: T-01 (which questions have answers for enough companies)
- risk: normal
- owns: docs/rebuild/DECISIONS.md, docs/rebuild/contract.md, docs/deep-dive/SPEC.md, docs/app-redesign/WORDS.md
- proves: A-03, A-07
- check: `DECISIONS.md` has a new decision, `contract.md` the route `/v1/companies/:ticker/before-you-buy` with a
  full example, `SPEC.md` the first chapter; each says when a question is left out.

## T-04 Server: customers, unsold goods, unpaid bills and the sum
- status: done
- depends: T-01 (the readers in `_lib/before_buy`), T-03 (names of the fields)
- risk: wide (the rules of the numbers sit twice and every Deep Dive uses them)
- owns: supabase/functions/_lib/before_buy/, supabase/functions/_lib/sec/fact_pack/, apps/dexter-worker/src/fact-pack/, supabase/functions/_lib/sec/company.ts
- proves: A-04, A-06
- check: new tests for growth of goods and bills against sales, and the sum "a fifth less"; the test that compares the
  two copies and the whole Deno suite pass.

## T-05 Server: the free block, the locked questions and the real counts
- status: done
- depends: T-03 (the contract), T-04 (the stored answers)
- risk: wide (public API, a new table)
- owns: supabase/functions/api/features/, supabase/functions/_lib/before_buy/, supabase/migrations/
- proves: A-03, A-04, A-05, A-07
- check: tests for a company with all answers, with some, and with none; a question without a stored answer is never in
  the reply; each count equals the stored check.

## T-06 App: the block on the company page and the new buying screen
- status: done
- depends: T-05 (the reply of the server)
- risk: wide (the company page)
- owns: apps/mobile/android/app/src/main/java/com/thesis/mobile/, apps/mobile/android/app/src/test/, apps/mobile/android/design-preview/src/
- proves: A-03, A-05, A-07
- check: unit tests and saved pictures: all lights good, one on, some answers missing, no answers, no connection.

## T-07 The first chapter "Let us disagree", without AI
- status: done
- depends: T-04 (the stored answers), T-03 (the chapter in SPEC.md)
- risk: wide (every Deep Dive is drawn by this code)
- owns: supabase/functions/_lib/reports/deep_dive_v2/, jobs/deep-dive/
- proves: A-04, A-05, A-06, A-07, A-08
- check: tests for a strong argument, a weak one and an old report without the new facts; the evidence that weakens the
  argument is always there; the existing tests pass.

# Moved from TASKS.md on 2026-12-28

## A score is true when read alone (findings 06 to 11)

## T-08 Report: lines from the year before, and scores that say what they cover
- status: done
- depends: —
- risk: wide (every Deep Dive and the free lights use derive.ts)
- owns: supabase/functions/_lib/reports/deep_dive_v2/, docs/deep-dive/SPEC.md, docs/rebuild/DECISIONS.md
- proves: A-09, A-11, A-12, A-13
- check: Deno tests: Apple 2025 is judged on the growth line set with the numbers up to 2024, not 2.1%, and changing the
  judged year's cash flow does not move its line; `nextLines` holds the lines for the next year and Risks shows them with the
  reason; the margin line is never below 0%; a company with a loss the year before is compared, not "Not yet known"; a missing
  figure is named; the score is "Cash against debt" with the years the cash lasts for a company that burns cash; no
  "Cash returned" score; "all four tests pass" names the four and says debt is not one of them. The existing tests of the folder pass.

## T-09 Server: banks, lenders, brokers and insurers
- status: done
- depends: T-08 (the checks and scores in derive.ts)
- risk: wide (public API, the payment gate, every Deep Dive)
- owns: supabase/functions/, jobs/, docs/rebuild/, docs/deep-dive/SPEC.md
- proves: A-10, A-14
- check: Deno tests: the sample bank report has no health score, no model, no price range, no debt or cash flow figure, no "not
  on record" for them, and the reason once in each place it matters; UnitedHealth, Visa and an asset manager are not touched; the company
  score of a bank has no question on cash left, cash behind the profit or debt; a purchase of a bank Deep Dive is refused while
  sales are open and free running works as now. A saved table compares old and new over the stored real companies. The whole Deno suite passes.

## T-10 App: the scope of the lights, and the score of a bank
- status: done
- depends: T-09 (the kind of company in the replies)
- risk: wide (the company page)
- owns: apps/mobile/android/app/src/, apps/mobile/android/design-preview/, docs/app-redesign/WORDS.md
- proves: A-10, A-12, A-13
- check: unit tests and saved pictures: no lights on with what the four tests look at, a bank's score with "Not asked of a
  bank", market pressure says it is about the whole market. An older server's reply without the new fields still opens.

## Tries of T-11 (2026-12-28)
  - try 1: one list of points for a year and a quarter, warnings cut at four -> saw a quarter with a loss under "Sales grew 6.4%", Intel's sales warning missing, 5.26 screens
  - try 2: points per period, warnings first -> saw real quarter pages up to 5.30 screens, a negative cash year not named as a worry, a quarter without a year before losing its table
  - try 3: points against a year before, shorter quarter pages -> saw a quarter with cash going out not named as a worry, 5.13 screens with the number check on
  - try 4: cash going out in a quarter, shorter still -> saw "It owes $0 more than it has" for as much cash as debt
  - try 5: after main was merged in -> saw "more cash than it owes" beside a quarter with net debt, and "it" for earnings per share; both fixed with a test, seen on 256 pages of 8 companies

# Moved from TASKS.md on 2026-12-28

## The picky customer (2026-12-29)

## T-11 The Deep Dive page: Short version, clear first warning, clear price, no repeated gaps
- status: done
- depends: —
- risk: wide (every Deep Dive is drawn by this code)
- owns: supabase/functions/_lib/reports/deep_dive_v2/, docs/deep-dive/SPEC.md, docs/rebuild/DECISIONS.md
- proves: A-15, A-16, A-17, A-18
- check: `deno test --allow-env --allow-net=127.0.0.1 _lib/reports` in `supabase/functions` passes with tests for: the pill gives
  the result before the limit; `1.250`, `1,250` and `150,500` ask and show no result until one is picked, `150,50` and
  `1.250,50` do not ask; the page opens in the Short version and the full one opens from the switch, a chapter chip and a
  link to a chapter; a report without a value says so in one place and has no empty chart. `harness/evidence/T-11/measure.js`
  on the sample pages shows the Short version at 360x780 in at most 5 screens (the full one is about 30).

## T-12 The app and the buying screen
- status: done
- depends: T-11 (one rule for "no value estimate")
- risk: normal
- owns: apps/mobile/android/, supabase/functions/_lib/billing/offer_preview.ts, supabase/functions/_lib/billing/offer_preview_test.ts, docs/rebuild/contract.md
- proves: A-16, A-18, A-19
- check: Deno tests for `offer_preview`, the app tests `AutopsyModelTest` and `DeepDiveOfferTest`, `tools/design-lint.sh`, and saved
  pictures of the purchase form with "1.250", the buying screen without a value estimate, and the new words for periods.
