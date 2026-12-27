## Try 0 (baseline)
harness:verifier · 2026-12-27 17:48 UTC · branch claude/project-thread-tw0neg · HEAD c2003c7 · changed: .gitignore CLAUDE.md .claude/ .gitattributes AGENTS.md harness/LEARNINGS.md harness/PRD.md harness/PROGRESS.md harness/TASKS.md harness/cloud-setup.sh harness/evidence/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-01: `deno test --allow-env jobs/accuracy supabase/functions/_lib/before_buy` passes | exact command in a scratch copy of the project; again in the project with `--no-lock` | fail | `try-0-check-as-written.log`, `try-0-check-nolock.log`: expected tests pass / saw `error: Import '.../supabase/functions/_lib/before_buy' failed, not found.` (exit 1) |
| T-01: tests for named customer shares, no customer above 10%, neither, and risk pages with a table of contents | searched all `*_test.ts` in `jobs` and `supabase/functions`; listed the folder | fail | `try-0-search.log`, `try-0-files.log`: expected 4 kinds of test / saw no match, and `before_buy`: No such file or directory |
| T-01, A-01: `jobs/accuracy/BEFORE_YOU_BUY.md` gives the counts over 100 companies and names the run whose log shows them | listed the file | fail | `try-0-files.log`: expected the file / saw `ls: cannot access 'jobs/accuracy/BEFORE_YOU_BUY.md': No such file or directory` |

Notes
- The existing tests alone pass: `try-0-existing-accuracy.log`, `5 passed | 0 failed` (`jobs/accuracy`, with `--no-lock`).
- `deno.lock` is behind `package.json` (typescript-eslint ^8.26.1 against ^8.77.0), see `try-0-frozen-existing.log`. Because of that, a passing
  run of the check in the project root may rewrite the tracked `deno.lock`. This is why the exact command ran in a scratch copy.
- A log of the workflow `rebuild-accuracy` was not looked for: there is no table yet that names a run.

## Try 1
harness:verifier · 2026-12-27 18:13 UTC · branch claude/project-thread-tw0neg · HEAD c7779d2 · changed: deno.lock harness/PRD.md harness/TASKS.md jobs/accuracy/README.md jobs/accuracy/BEFORE_YOU_BUY.md 

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-01: `deno test --allow-env jobs/accuracy supabase/functions/_lib/before_buy` passes | with `--no-lock`, then exactly as written | pass | `try-1-test.log`, `try-1-test-as-written.log`: both `17 passed, 0 failed`, exit 0 |
| T-01: tests for named customer shares, no customer above 10%, neither, and risk pages with a table of contents | read the tests, matched them to the run | pass | `try-1-test.log`: `the marked shares of the newest year` ok, `a report that says no customer is that large` ok, `a report that says nothing about them` ok, `the real part, not the line in the table of contents` ok |
| T-01, A-01: `BEFORE_YOU_BUY.md` gives the counts over 100 companies and names the run whose log shows them | fetched the log of run 52149656352 (success, code of HEAD c7779d2, input `top:1-104 --before-buy`); compared every number with its totals, and recounted them from its 100 company lines | pass | `try-1-run-52149656352.log`, `try-1-recount.log`: `Companies read: 100`; 22, 15, 13, 65, 78, 62, 78, 65, 71 equal in table, log and recount; the 4 not read match |

Notes
- Side effect of this try: the exact command, without `--no-lock`, changed one line of the tracked `deno.lock` (typescript-eslint ^8.26.1 to
  ^8.77.0). The file was clean before. It is NOT restored: the command to put it back was not approved. See `try-1-denolock-side-effect.log`.
- Wording in `BEFORE_YOU_BUY.md`: "The rest are mostly banks and insurers". The 22 companies without these numbers are 12 banks, 3 other
  financial companies (AXP, BLK, SCHW) and 7 others (NVS, NFLX, TM, WELL, BHP, TTE, SONY). None is an insurer.
- The examples for Lilly, Amgen, Gilead and Merck match the marks in `try-1-run-52150135142.log`; all 8 companies are "not found" in the main run.
- Not checked: whether the answers for each company are right against the reports themselves (sec.gov cannot be opened from here).
