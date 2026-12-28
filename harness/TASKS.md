# Tasks — Thesis

Status: `todo` | `doing` | `done` | `blocked` | `superseded by T-xx` (closed; T-xx does the work).
A task is ready when its status is `todo` and every task in `depends` is `done`.
`- [x] T-xx title` is a finished task; its full entry is in `harness/archive.md`.
Tasks with no shared `owns` files can run in parallel.
`depends` names the output each earlier task gives this one: `T-02 (the User type in models.ts)`.
`risk: wide (<why>)` for shared utilities, auth, schemas, public APIs and hot spots; else `normal`.

## The part without AI

Done tasks (full entries in `harness/archive.md`):
- [x] T-01 Count over 100 companies
- [x] T-02 Mock-up of the three screens
- [x] T-03 Write the new rules down
- [x] T-04 Server: customers, unsold goods, unpaid bills and the sum
- [x] T-05 Server: the free block, the locked questions and the real counts
- [x] T-06 App: the block on the company page and the new buying screen
- [x] T-07 The first chapter "Let us disagree", without AI

## A score is true when read alone (findings 06 to 11)

Done tasks (full entries in `harness/archive.md`):
- [x] T-08 Report: lines from the year before, and scores that say what they cover
- [x] T-09 Server: banks, lenders, brokers and insurers
- [x] T-10 App: the scope of the lights, and the score of a bank

## The picky customer (2026-12-29)

## T-11 The Deep Dive page: Short version, clear first warning, clear price, no repeated gaps
- status: doing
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
- status: doing
- depends: T-11 (one rule for "no value estimate")
- risk: normal
- owns: apps/mobile/android/, supabase/functions/_lib/billing/offer_preview.ts, supabase/functions/_lib/billing/offer_preview_test.ts, docs/rebuild/contract.md
- proves: A-16, A-18, A-19
- check: Deno tests for `offer_preview`, the app tests `AutopsyModelTest` and `DeepDiveOfferTest`, `tools/design-lint.sh`, and saved
  pictures of the purchase form with "1.250", the buying screen without a value estimate, and the new words for periods.
