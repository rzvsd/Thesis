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

## Try 2
harness:verifier · 2026-12-27 19:43 UTC · branch claude/project-thread-tw0neg · HEAD 918e3525 · changed: none (own scratch test removed; its text is kept in try-2/)

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-06: the four test classes | gradle as prescribed | pass | `try-2/try-2-unit.log`: 4 + 4 + 3 + 5 = 16 tests, 0 failed |
| 1 / A-05: the fault of try 1 is gone | own test over all 15 counts of lights and all 16 sets of questions | pass | `try-2/try-2-break-2.log`: h_words passed; "So what could go wrong?" only with strongest_argument, no light on and not all four unknown |
| A-03: a lock only for a question the server names | project tests; read `BeforeYouBuyBlock.kt`, `BeforeYouBuy.kt` | pass | `try-2/try-2-unit.log`: withoutQuestionsThereIsNoButton, whatIsMissingOrNewIsLeftOut passed. Server side: try 1 |
| 2: only without a Deep Dive, and once the Deep Dives are loaded | project test; read `NameScreen.kt:1140`, `MainViewModel.kt:4170, 1767, 4240` | pass (ViewModel read, not run) | whoHasADeepDiveDoesNotSeeIt passed; `beforeBuy()` is null until `reportHistoryLoaded`, and the page is rebuilt after it |
| 3a: late answer, page scrolled, then back at the top; page opened at a section, with and without animation | own tests | pass | `try-2/try-2-break-2.log`: a, b, d, e passed (marker 174.0 -> 174.0) |
| 3b: scrolled while the page still loads | own test: answer there while `isLoading`, scroll 300, loading ends | fail | expected the block stays away / saw it come in, "key numbers" 338 -> 1259 (without the answer 338 -> 366). `try-2/try-2-break-2.log`: "the block came in above a scrolled page" |
| 3c: scrolled past the block, page left and made again | own test with the project's `Rotation` | fail | expected the page at the same place / saw it moved, 267.0 -> -626.0, block gone. `try-2/try-2-break-2.log`: "page moved on return" |
| 4: a failed read is asked again, a 404 is an answer | project test, own test; read `ProductApiClient.kt:401`, `MainViewModel.kt:252` | pass (client and ViewModel read, not run) | `try-2/try-2-break-2.log`: g passed: failure asked again, null not asked again, old answer kept when a later read fails |
| 5: texts for unknown tests, company with losses | read `derive.ts:529` (no answer without a positive net profit) beside `BeforeBuyCopy.lede` | pass | "One of them can’t be done with what it reports." |
| 6 / A-07: no advice words, no hint which light | own word check over the same combinations | pass | `try-2/try-2-break-2.log`: h_words passed |
| The Android-only code builds (MainViewModel, ProductApiClient) | GitHub checks of PR 235 on this HEAD | unproven | `try-2/try-2-ci.log`: android and android-release still in progress at 19:43 UTC |

Notes
- 3b, cause: `NameScreen.kt:752` sets `beforeBuyIn` as soon as there is an answer at the top, but `NameScreen.kt:1140` hides the block until
  `isLoading` ends. `openName()` always starts with `isLoading = true` and waits for the notes from the server, so this happens when the answer is
  kept from an earlier visit or is faster than the notes. No project test has it.
- 3c, cause: `beforeBuyIn` is `remember`, the scroll position is saved. Turning the phone, or coming back to a page that was taken off the screen, makes it again.
  Tested with the saved state only, not in the whole shell.
- First run of the own test (`try-2/try-2-break.log`): case c failed there because my marker text is not drawn while loading; `-2.log` is the corrected one.
- Not touched by this change: the buying screen says "For one of them the company gives no numbers" (`DeepDiveOfferCopy.kt:44`), which is not true for a company
  with losses: it gives them, the test cannot be done.
- 3c in daily use (read, not run): "See the answers" pushes the page `DeepDivePick` on the same tab (`MainViewModel.kt:3553`). Somebody who scrolled down to
  that button and then goes back finds the block gone and the page moved.

## Try 3
Run by the building session, not by a verifier · 2026-12-27 19:50 UTC · on top of 918e3525

The two faults of try 2 are fixed: that the block has come in is saved with the page, and it no longer waits for the page to
finish loading. The verifier's own test class of try 2 was run again: 9 tests, 0 failed. Its check c now expects the block to be
there from the start; "Key numbers" moves by 28 px with and without the block. Coming back to a scrolled page: 267 -> 267 px.
`BeforeYouBuyTest` keeps both cases (6 tests). The older text "the company gives no numbers" on the buying screen is corrected too.
