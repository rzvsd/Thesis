# Tasks — Thesis: the sceptic before you buy

Status: `todo` | `doing` | `done` | `blocked` | `superseded by T-xx` (closed; T-xx does the work).
A task is ready when its status is `todo` and every task in `depends` is `done`.
`- [x] T-xx title` is a finished task; its full entry is in `harness/archive.md`.
Tasks with no shared `owns` files can run in parallel.
`depends` names the output each earlier task gives this one: `T-02 (the User type in models.ts)`.
`risk: wide (<why>)` for shared utilities, auth, schemas, public APIs and hot spots; else `normal`.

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

## The picky customer (2026-12-29)

## T-08 The Deep Dive page: Short version, clear first warning, clear price, no repeated gaps
- status: doing
- depends: —
- risk: wide (every Deep Dive is drawn by this code)
- owns: supabase/functions/_lib/reports/deep_dive_v2/, docs/deep-dive/SPEC.md, docs/rebuild/DECISIONS.md
- proves: A-09, A-10, A-11, A-12
- check: `deno test --allow-env --allow-net=127.0.0.1 _lib/reports` in `supabase/functions` passes with tests for: the pill gives
  the result before the limit; `1.250`, `1,250` and `150,500` ask and show no result until one is picked, `150,50` and
  `1.250,50` do not ask; the page opens in the Short version and the full one opens from the switch, a chapter chip and a
  link to a chapter; a report without a value says so in one place and has no empty chart. `harness/evidence/T-08/measure.js`
  on the sample pages shows the Short version at 360x780 in at most 5 screens (the full one is about 30).

## T-09 The app and the buying screen
- status: doing
- depends: T-08 (one rule for "no value estimate")
- risk: normal
- owns: apps/mobile/android/, supabase/functions/_lib/billing/offer_preview.ts, supabase/functions/_lib/billing/offer_preview_test.ts, docs/rebuild/contract.md
- proves: A-10, A-12, A-13
- check: Deno tests for `offer_preview`, the app tests `AutopsyModelTest` and `DeepDiveOfferTest`, `tools/design-lint.sh`, and saved
  pictures of the purchase form with "1.250", the buying screen without a value estimate, and the new words for periods.
