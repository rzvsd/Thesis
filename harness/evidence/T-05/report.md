## Try 1
harness:verifier · 2026-12-27 18:35 UTC · branch claude/project-thread-tw0neg · HEAD 5b7ecdc · changed: deno.lock (not mine, hash the same before and after) harness/evidence/T-04/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-05: tests for a company with all answers, with some, and with none | server suite; the real route, ingest and stores on a throwaway local Postgres with the migrations | pass | `try-1-real-database-2.log`: AALL 4 questions, SOME 1, NONE `"questions":[]`; `../T-04/try-1-server-suite.log`: `before you buy: lights, the fact and only the questions that have an answer ... ok` |
| T-05, A-03: a question without a stored answer is never in the reply | same; 3000 random companies: is each question answered in the chapter? | pass | `../T-07/try-1-break-fuzz.log`: no `UNANSWERED` line. For figures before the number check, see the notes |
| T-05, A-04: each count equals the stored check | the reply has no counts; those of the chapter are tested with the stored check | pass | `../T-07/try-1-mutations.log`: `reports opened + 1 -> FAILED`, `checked shows shown -> FAILED`. The stored count itself can be wrong: T-07 |
| No new table needed | saved and read back on that Postgres; no migration in the commit | pass | `try-1-real-database-2.log`: AALL `"percent":22,"percent_before":12`; `try-1-db-tests.log`: `320 passed, 0 failed` |
| A-05, A-07 | the reply holds keys and numbers, no texts | pass | `try-1-real-database-2.log`. The words on the screen are T-06, not built |
| break: the SEC gives the list of reports but not the numbers, the stored copy is from before this change | real route and `readCompany`, SEC faked | fail | `try-1-break-sec-numbers-down.log`: expected 503 sec_unavailable / saw 404 no_numbers "This company has no yearly numbers at the SEC." |
| break: customer of another year, a symbol that moved to another company | same Postgres | pass | `try-1-real-database-2.log`: OLDY and MOVD `"fact":null` |
| break: a fund without numbers, an unknown and a bad symbol | same Postgres | pass | `try-1-real-database-2.log`: 404 no_numbers, 404 ticker_not_found, 422 |

Notes
- The fail comes from `_lib/sec/company.ts` (numbers fail, `stale: false`) and `before_buy.ts` (reads that as "no numbers"). Every copy
  stored today is from before this change, so the first reader of each company can meet it.
- jsonb holds: the free part is in `company_sec.key_numbers`, the share in `financial_snapshots.data`.
- `pgCustomersOf` has no test in the project; it was only run here. A route test for a company with no questions is missing too.
- The free questions use figures from before the number check. When the check takes out the goods, the paid chapter has no answer to
  that question (`../T-07/try-1-break-cases.log`, INVENTORY LEFT OUT).
- `try-1-real-database.log` stopped on a mistake of my script, not of the code; `-2` is the good run. Two migrations (pg_cron) could
  not run here and have nothing to do with this.

## Try 2
harness:verifier · 2026-12-27 18:49 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed: deno.lock (not mine, hash the same before and after)

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-05: a company with all answers, with some, and with none | real route, stores and ingest on a throwaway local Postgres | pass | `try-2-real-database.log`: AALL 4 questions, SOME 1, NONE `"questions":[]` |
| T-05, A-03: a question without a stored answer is never in the reply | same; 3000 random companies | pass | `../T-07/try-2-break-fuzz.log`, first part: no `UNANSWERED` line |
| T-05, A-04: each count equals the stored check | `tests.on` against the lights the chapter names | pass | same file, first part |
| Owner: neither free reply says which light is on | keys and values of both replies | pass | `try-2-real-database.log`, `try-2-buying-screen-reply.log`: `"tests":{"on":2,"unknown":0}`, `"which_light"`, no name |
| break: the SEC gives the list of reports, not the numbers | same case as try 1 | pass | `try-2-sec-numbers-down.log`: expected 503 / saw 503 sec_unavailable |
| break: a fund without yearly numbers, asked again | real route on Postgres; and with the SEC faked and up | fail | `try-2-fund-asked-twice.log`: expected 404 no_numbers / saw 503 sec_unavailable "The SEC can't be reached right now. Try again in a minute." |
| break: a listed symbol without an SEC number | real route, fake store | fail | same file: expected 404 no_numbers / saw 503 sec_unavailable |
| break: customer of another year, a moved symbol, an unknown and a bad symbol | same Postgres | pass | `try-2-real-database.log`: OLDY and MOVD `"fact":null`; 404; 422 |

Notes
- The fund worked in try 1 (404), so this is new. `numbersToJson` (`_lib/sec/store.ts`) stores nothing when there are no key numbers, so
  `beforeBuy: null` comes back as missing, and `before_buy.ts` now reads missing as "the SEC did not answer". Only the first reader gets 404.
- The route test has `FUND: found(null)`, which never comes out of the real store after the first read. That is why it stays green.

## Try 3
harness:verifier · 2026-12-27 18:53 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed (not committed): deno.lock (hash the same before and after), docs/deep-dive/SPEC.md, jobs/accuracy/BEFORE_YOU_BUY.md, _lib/before_buy/argument(_test).ts, _lib/reports/deep_dive_v2/chapter_disagree(_test).ts, api/features/companies/before_buy(_test).ts, harness/evidence/

| Check | How run | Result | Evidence |
|---|---|---|---|
| Open fail 1: a fund without yearly numbers, asked again | real route and `readCompany`, copy kept through `numbersToJson`/`numbersFromJson`, SEC faked and up | pass | `try-3-fund-asked-twice.log`: 5 times `saw 404 no_numbers`, up to 7 hours later |
| Open fail 1: a listed symbol without an SEC number | same | pass | same file: `saw 404 no_numbers` |
| T-05, A-03, A-04: tests; only answered questions; counts | server suite; 3000 random companies | pass | `../T-04/try-3-server-suite.log`: `984 passed, 0 failed`; `../T-07/try-3-break-fuzz.log`, first part: no `UNANSWERED` |
| Owner: the free reply does not say which light is on | 12000 random companies | pass | same file: no `LIGHT NAMED IN FREE REPLY` |
| break: never read before, the numbers of the SEC are down | same as row 1 | pass | `try-3-numbers-down.log`: `expected 503 / saw 503 sec_unavailable`, twice; then 404 when up |
| break: a company without numbers so far files its first yearly report, the numbers are down at that moment | same | fail | same file: `expected 503 sec_unavailable / saw 404 no_numbers` |

Notes
- The last row is minor, not a blocker: rare, new since try 2, and right again at the next read (at most 6 hours later). The route takes "read once, had none"
  for an answer, also when a newer report is out (`numbersAccession` is not looked at).
- A known fund gets 503 while the whole SEC is down and the copy is over 6 hours old. That passes by itself.
- The real database was not used again; the kept form went through the real store functions.
