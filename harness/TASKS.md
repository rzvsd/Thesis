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

Done tasks (full entries in `harness/archive.md`):
- [x] T-11 The Deep Dive page: Short version, clear first warning, clear price, no repeated gaps
- [x] T-12 The app and the buying screen

## A new Deep Dive engine (D37, 2026-12-29)

Plan: https://claude.ai/artifact/MzxXsdntswerq13qBQezoQ. At most $10 of AI in total. Sales stay off until T-18 passes.
- [x] T-13 Stop the harm: no share value, no sales forecast, a fair light on cash (`evidence/T-13`)
- [x] T-14 The exam: 60 companies, answers from their reports, and the score of today's engine (`evidence/T-14`)
- [x] T-15 Facts with one meaning in every year (Coca-Cola's investments, Target's cash) (`evidence/T-15`)
- [x] T-16 Reading with AI: one-time events and the business, each with its checked sentence (`evidence/T-16`)
- [ ] T-17 Judging by kind of company, with a second reader (`evidence/T-17`). Check (D41): the frozen reader takes the 32
  companies of `STOPPED` in two runs, `judge stopped:1` and `judge stopped:2`; under 5 objections about a cause left out (about 44 before)
- [ ] T-18 Final test on 40 unseen companies in a row, outside the exam and the 250 largest (depends: T-17). Each page read
  next to its report, plus the frozen reader. Serious: a wrong main figure, or a statement or judgement the report contradicts
