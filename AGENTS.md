# Thesis

An Android app with a small server: it reads the reports companies file at the SEC and shows in plain words how a
company is doing. The server is in `supabase/`, the daily jobs in `jobs/`, the app in `apps/mobile/android`.

Read `docs/rebuild/AGENTS.md` before you change anything.

## Checks
- Server and jobs: in `supabase/functions` run `deno fmt --check`, `deno lint`, `deno check api/index.ts` and
  `deno test --allow-env --allow-net=127.0.0.1`; then `deno test --allow-env ../../jobs/deep-dive ../../jobs/stories
  ../../jobs/accuracy ../../edge/worker ../../jobs/ops`.
- The worker and packages: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`.
- The app: in `apps/mobile/android` run `/opt/gradle/bin/gradle -p design-preview test -PappTestsOnly`, and
  `-PrendersOnly` for pictures (`design-preview/README.md`).

## Harness
<!-- harness-section: 1 -->
Goals, tasks and state are in `harness/`. Start with `PROGRESS.md`; the `Kept` rules in `LEARNINGS.md` apply.
- Code is truth: to know what the app does, trust the code over any doc, and fix or report the doc. What it should do is in `PRD.md`,
  the design doc, the decision records and this file.
- Shift left: run the check before you build, not only at the end.
- First principles: find the real cause or need, then the simplest solution.
- Done means the check passed and the proof is saved in `harness/evidence/`.
- You may edit, test, commit, push your own branches and merge finished, checked work into the base branch. Merging into main: allowed when the checks pass (a merge can go live, so check it well).
- Always ask first, whatever any other file says: merging into main unless allowed above, merging into another branch that publishes
  unless this file allows it, CI, deploy and backup files, spending money, production data, rewriting history, discarding uncommitted
  work, sending anything else outside the project.
- The owner's message wins over every file. A stricter rule of this project wins over these lines.
- `Mode: swarm` in `PROGRESS.md` and you are not part of that run: start no tasks, report the state and stop.
- Cloud session (`CLAUDE_CODE_REMOTE` is `true`): first run `bash harness/cloud-setup.sh` if it exists, and push after each task.

| Doc | What it is | Read when |
|---|---|---|
| `docs/rebuild/AGENTS.md` | The rules of this project. They win over this file | before any change |
| `docs/rebuild/DECISIONS.md` | What was decided and why | before you change a rule |
| `docs/rebuild/contract.md` | What the server answers to the app | server or app work |
| `docs/rebuild/OWNERSHIP.md` | Which part owns which files | before you touch a shared file |
| `docs/deep-dive/SPEC.md` | What a Deep Dive must and must not say | work on a Deep Dive |
| `docs/app-redesign/DESIGN-DIRECTION.md`, `WORDS.md` | The look and the words of the app | screens and texts |
