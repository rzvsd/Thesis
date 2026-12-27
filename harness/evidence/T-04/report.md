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
