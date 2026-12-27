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
