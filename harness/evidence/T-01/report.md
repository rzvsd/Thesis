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
