## Try 1
harness:verifier · 2026-12-27 18:35 UTC · branch claude/project-thread-tw0neg · HEAD 5b7ecdc · changed: deno.lock (not mine, hash the same before and after) harness/evidence/T-04/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-04: new tests for growth of goods and bills against sales | server suite; 9 deliberate mistakes in a scratch copy | pass | `try-1-server-suite.log`: `argument: goods that grow much faster than sales, with what speaks against it ... ok`; `../T-07/try-1-mutations.log`: threshold off = 5 tests fail |
| T-04: the sum "a fifth less" | test, counted by hand: 22% / 5 = 4.4%, of 1.6B = 70.4M; a quarter in place of a fifth in a scratch copy | pass | `../T-07/try-1-mutations.log`: `the sum uses a quarter, not a fifth -> FAILED, 72 passed, 1 failed` |
| T-04: the test that compares the two copies | `corepack pnpm test` in `apps/dexter-worker` | pass | `try-1-worker-suite.log`: `pass 223, fail 0`; `the api's copy of companyfacts.ts is the same` and the 5 others ok |
| T-04: the whole Deno suite | server suite, then the jobs suite in the form of `AGENTS.md`, both with `--no-lock` | pass | `try-1-server-suite.log`: `981 passed, 0 failed, 51 ignored`; `../T-07/try-1-jobs-suite-agents-form.log`: `68 passed, 0 failed` |
| A-04 (numbers) | tests above; a figure that the number check took out | pass | `../T-07/try-1-break-cases.log`: INVENTORY LEFT OUT: the argument on goods is gone |
| A-06 | existing tests in the suites above | pass | `981 passed`, `223`, `68`, 0 failed. See T-07 for two sentences that changed |

Notes
- The jobs suite started from the root stops with TS2345 in `jobs/ops/backup_store.mts:149`. That file is not in this commit and `main`
  gives the same error (`../T-07/try-1-main-same-error.log`). From `supabase/functions`, as CI does, it passes.
- `deno fmt --check`, `deno lint` and `deno check` pass (`try-1-static.log`). Of the ignored database tests, those in `_lib/evaluators`, `sec`, `billing`, `jobs` and `store` ran in T-05; the rest did not.
- No red-first run was done. The deliberate mistakes above show that the new tests can fail.
- `argument.ts:146` gives "cash_arrives" as a weakening fact also for a loss. It is a fail in T-07.
- `try-1-wide-review.md` is of another reviewer, not of this run.

## Try 2
harness:verifier · 2026-12-27 18:49 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed: deno.lock (not mine, hash the same before and after)

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-04: tests for growth of goods and bills, and the sum "a fifth less" | server suite | pass | `try-2-server-suite.log`: `984 passed, 0 failed, 51 ignored` |
| T-04: the test that compares the two copies | worker suite | pass | `try-2-worker-suite.log`: `pass 223, fail 0` |
| T-04: the whole Deno suite | server suite, jobs suite | pass | `984 passed, 0 failed`; `../T-07/try-2-jobs-suite.log`: `68 passed, 0 failed`; `try-2-static.log` |
| Blocker 1: "no yearly numbers" when the SEC did not answer | real route, SEC faked | fail | the old case is fixed (503). The fix breaks the other side: expected 404 no_numbers for a fund / saw 503 sec_unavailable, for good (T-05) |
| Blocker 2: "the profit is real money" at a loss | 9000 random companies, tests | pass | `../T-07/try-2-break-fuzz.log`: 2639 with a loss, none with that sentence |
| Blocker 3: "it can take a bad year" | same, and a made-up case | fail | the loss is looked at now, the cash that goes out is not: expected no such sentence / saw it at net cash 50M and free cash flow -900M (`../T-07/try-2-break-cases.log`) |
| Blocker 4: a buyer gets an old Deep Dive without the chapter | job service with fakes | pass | `../T-05/try-2-old-one-without-chapter.log`: for sale: 202, a new one is made. See the note on free ones |
| Minor 5: one report counted twice | same case as try 1 | pass | `../T-07/try-2-report-count.log`: expected 2 / saw 2 |
| Minor 6: a question unanswered after goods or bills were taken out | 3000 random companies, 3 made-up cases | pass | `../T-07/try-2-break-fuzz.log`: goods_and_bills always answered. For another figure see T-07 |

Notes
- Blocker 4: when nobody has to pay (sales closed, or a free company) the old Deep Dive without the chapter is still handed out.
- Minor 7 (the customer's share is lost when a later run cannot open the report) is still so. Known.
- Minor 8 is solved: the text says "unsold goods (inventories) and sales", no longer the name of a line. Minor 9 belongs to T-06.

## Try 3
harness:verifier · 2026-12-27 18:53 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed (not committed): deno.lock (hash the same before and after), docs/deep-dive/SPEC.md, jobs/accuracy/BEFORE_YOU_BUY.md, _lib/before_buy/argument(_test).ts, _lib/reports/deep_dive_v2/chapter_disagree(_test).ts, api/features/companies/before_buy(_test).ts, harness/evidence/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-04: its tests and the whole Deno suite | server suite, jobs suite | pass | `try-3-server-suite.log`: `984 passed, 0 failed, 51 ignored`; `../T-07/try-3-jobs-suite.log`: `68 passed, 0 failed` |
| T-04: format, lint, types | `deno fmt --check`, `deno lint`, `deno check api/index.ts` | pass | `try-3-static.log`: `fmt 0`, `lint 0`, `check 0` |
| T-04: the test that compares the two copies | not run again: `apps/dexter-worker` did not change since try 2 | pass (try 2) | `try-2-worker-suite.log`: `pass 223, fail 0` |
| Blocker 1: a fund got 503 for good | see T-05 | pass | `../T-05/try-3-fund-asked-twice.log` |
| Blocker 3: "it can take a bad year" beside a cash drain | see T-07 | pass | `../T-07/try-3-break-cases-2.log`. Still said when free cash flow is not known: see T-07 |

Notes
- 51 tests ignored need a database; not run in this try. The SQL of the store did not change since try 2.
