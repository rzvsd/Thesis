## Try 1
harness:verifier · 2026-12-27 18:35 UTC · branch claude/project-thread-tw0neg · HEAD 5b7ecdc · changed: deno.lock (not mine, hash the same before and after) harness/evidence/T-04/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-03: `DECISIONS.md` has a new decision | read the diff | pass | `try-1-docs.log`: `## D24 The sceptic before you buy (owner, 2026-12-27)` |
| T-03: `contract.md` has the route with a full example | read the route's row, searched the file for an example of it | fail | `try-1-docs.log`: expected a full example / saw every field with its possible values, but no example reply with values |
| T-03: `SPEC.md` has the first chapter | read section 3.0 | pass | `try-1-docs.log`: `3.0 "Let us disagree", before chapter 01 (D24)` |
| T-03: each says when a question is left out | read all three | pass | `try-1-docs.log`: D24 "only when the stored numbers answer it"; contract "Only questions the stored numbers answer"; SPEC "Only when the report gives a customer's share" |
| A-03, A-07 (rules only) | read | pass | D24 has the lock rule, SPEC says "never says a company is safe". The proof in code is in T-05 and T-07, the app part in T-06 (not built) |

Notes
- The other routes of `contract.md` have field lists and no examples either. Add one, or change the words of the check.
- SPEC 3.0 does not name the card "Do unsold goods or unpaid bills grow faster than sales?", nor when it is left out.
- D24 names the light that is on. `PRD.md` still has that as an open question for the owner (it blocks T-05 and T-06). D24 says so itself.
