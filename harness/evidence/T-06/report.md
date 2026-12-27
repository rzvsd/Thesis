## Try 1
harness:verifier · 2026-12-27 19:32 UTC · branch claude/project-thread-tw0neg · HEAD 6fcfa0da · changed: deno.lock (not mine, hash the same before and after)

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-06: unit tests | app tests as prescribed | pass | `try-1-unit.log`: 987 tests, 0 failed |
| T-06: pictures of all good, one on, some missing, no answers, no connection | screens as prescribed, looked at | pass | `try-1-screens.log`: 64 tests, 0 failed; `try-1-company-page-states.jpg`, `try-1-no-answer-large-text-buying.jpg`. "No connection" is drawn as "no answer came": the block is absent |
| A-03: a lock only when the answer is stored | server tests; app tests; own test with one question | pass | `try-1-server.log`: 18 passed, 0 failed; `try-1-break.log`: noStrongArgumentIsNotAsked, noAnswerNoBlock PASSED |
| A-05: an honest text without a strong argument | own picture: lights fine, the only question is about goods and bills | fail | expected a text that does not suggest a problem / saw "No warning lights are on. So what could go wrong?" (`try-1-break-no-strong-argument.jpg`, left). `BeforeBuyCopy.kt:15` |
| A-07: no advice words | project's word check, own check of the words it leaves out | pass | `try-1-unit.log`: theWordsAreNoAdvice ok; `try-1-break.log`: allWords PASSED |
| Owner's choice: only how many lights | read the code, all headlines, own word check | pass | `try-1-break.log`: allWords PASSED; the reply has no name of a light |
| break: no numbers for all four tests, one customer with 100%, phone 360 wide | picture | pass | `try-1-break-no-strong-argument.jpg`, right |
| break: empty fields from the server, no connection then a second try, page still loading | own tests | pass | `try-1-break.log`: nullsFromTheServer, keeper, loadingNoBlock PASSED |
| break: two fast taps on "See the answers" | own test; read MainViewModel.kt:3549 | pass | `try-1-break.log`: asked 2 times; the ViewModel drops the second (read, not run) |
| The Android-only code builds (MainViewModel, ProductApiClient) | no Android SDK here, commit not pushed so no CI | unproven | missing: `:app:testDebugUnitTest` in CI |

Notes
- A-05: the server does send this. `argument_test.ts` has a company with a 15% customer: no strong argument, questions `["largest_customer"]`.
  Its Deep Dive then opens with "We looked for a strong argument ... and found none". The headline looks at "any question", not at
  `strongest_argument`. No project test or picture has this case. With no question at all the text is fine (Netflix picture).
- Test data: the "quiet" buying picture says no light is on and also asks "Which warning lights are on". The server cannot send that (`ShellRenders.kt:118`).
- `CompanyMarketKeeperTest.kt:34` only ever lets the new read fail; a good answer is not tested there. My scratch test did it.
- If only this read fails and boss trades load, it is tried again after five minutes (`CompanyMarketKeeper.kt:63`), as prices already are. Read, not run.
