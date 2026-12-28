## Try 0 (baseline)
harness:verifier · 2026-12-28 22:04 UTC · branch detached worktree /tmp/thesis-old · HEAD 133a0fc6 · changed: harness/PRD.md harness/PROGRESS.md harness/TASKS.md harness/archive.md (no code)

Search in the app's code only. No Gradle build and no pictures, as asked. All in `try-0-grep.log`.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-13: "No warning lights are on" says what the four tests look at, and that debt is not one | grep of the texts | fail | expected that debt is not one of them / saw "Four tests on the company's own numbers, the same for every company." (`BeforeBuyCopy.kt:23`, `DeepDiveOfferCopy.kt:42`) |
| A-10: a bank's score with "Not asked of a bank" | grep | fail | expected "Not asked of a bank" / saw only "Not reported" (`EightCopy.kt:40`) |
| A-12: market pressure says it is about the whole market | grep | fail | expected "whole market" / saw "... put on the US economy. Higher means more pressure. It is not about your companies." (`InboxCopy.kt:200`), so close to it already |
| An older server's reply without the new fields still opens | grep of the two parsers | fail | expected new fields and a test without them / saw no field for the kind of company in `BeforeYouBuy.kt` or `EightChecks.kt` |
| Saved pictures of these states | file search | fail | expected pictures / saw none; the states do not exist yet |


## Try 1
harness:verifier · 2026-12-28 22:26 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 56 files under apps/, docs/, harness/, supabase/, plus new yardsticks.ts, financial.ts and their tests (uncommitted)

Judged on the app tests, the pictures, the code and an own probe on the built classes. The full run of all "*Test" had not finished.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-13: no lights on, with what the four look at | picture, light, and at double text size | pass | `try-1-before-buy-all-good-light.png` |
| A-10: a bank's lights and score | pictures | pass | `try-1-before-buy-bank-light.png`, `try-1-name-source-score-bank-light.png`: "Not asked of a bank" |
| A-12: market pressure is about the whole market | picture | pass | `try-1-macro-loaded-light.png` |
| An older server's reply without the new fields | own replies through the real parsers | pass | `try-1-parsers.log`: kind null, asked true; an unknown kind reads "a finance company" |
| Unit tests of the app | log of the other process | pass | `try-1-app-tests.log`: 1005 passed, 0 failed |
| All "*Test" of the design preview | not finished | unproven | no `app3.log` yet |


## Try 2
harness:verifier · 2026-12-28 22:34 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 57 files under apps/, docs/, harness/, supabase/, plus new financial.ts, yardsticks.ts, financial_test.ts and their tests (uncommitted)

Gradle was in use, so it was not started. Judged on the logs of the other process, its pictures and the code.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-13: no lights on, with what the four look at | picture | pass | `try-2-before-buy-all-good-light.png`: "They look at sales, profit margin, cash and new shares, not at debt." |
| A-10: a bank's lights and score | pictures | pass | `try-2-before-buy-bank-light.png`, `try-2-name-source-score-bank-light.png`: "Not asked of a bank" |
| A-10: no locked questions and no "See the answers" without questions | picture, `BeforeYouBuyBlock.kt:72` | pass | `try-2-before-buy-bank-light.png` |
| A-12: market pressure is about the whole market | picture | pass | `try-2-macro-loaded-light.png` |
| An older server's reply without the new fields | parser code not changed since try 1; tests | pass | `../T-10/try-1-parsers.log`; parser tests pass in app1 and app3 |
| Unit tests of the app | app1 log | pass | `try-2-app-tests.log`: 1005 passed, 0 failed. Run before the last edit of `EightCopy.kt` (22:27), a change of one text |
| Run of the pictures (app2) | log | fail | `try-2-app-tests.log`: 1089 tests completed, 4 failed: KitCompareTableTest, NoteHitTest, ShellBackGestureTest (2). Marked as a note: `../companies-tab/report.md` lists the same 4 on main, and this change does not touch them. Not run on main again here |
| All "*Test" with the last code (app3) | not finished | unproven | log still growing; the same 4 failures so far |

Note: the pictures are also from before the last edit; the text of "No score" for a bank was only read in the code. On a bank's page the buttons "Get a Deep Dive" stay below the block, so while sales are open they still lead to a refusal.

## Try 3
harness:verifier · 2026-12-28 22:38 UTC · branch claude/project-thread-8s1tps · HEAD 133a0fc6 · changed: 66 paths under apps/, docs/, harness/, supabase/ (uncommitted, same set of work as try 2)

No Gradle started. Judged on the logs and result files of the other process, copied in short to `try-3-app-tests.log`.

| Check | How run | Result | Evidence |
|---|---|---|---|
| Unit tests of the app, after the last text change (`EightCopy.kt`, 22:27) | app4 log and 108 xml files, 22:35 | pass | `try-3-app-tests.log`: 1005 passed, 0 failed, BUILD SUCCESSFUL |
| Tests of the design preview (app2) | log | fail | `try-3-app-tests.log`: 1089 tests completed, 4 failed: KitCompareTableTest, NoteHitTest, ShellBackGestureTest (2). note: `../companies-tab/report.md` lists the same 4 on main; not run on main again here |
| All "*Test" with the last code (app3) | log | unproven | stopped without a summary: 416 passed, the same 4 failed |

app2 is the design preview half only (`-PrendersOnly`), not every test, and it was compiled before the last text change. So no picture shows that last text.
