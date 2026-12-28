## Try 1
harness:verifier · 2026-12-28 22:35 UTC · branch claude/project-thread-rx15n5 · HEAD 3faa7bc · changed: ?? harness/evidence/T-08/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-09 check: Deno tests for `offer_preview` | `offer_preview_test.ts`, `billing/deep_dive_test.ts` | pass | `try-1-deno-offer.log`: `21 passed, 0 failed` |
| T-09 check: `AutopsyModelTest` | gradle, `--rerun-tasks` | pass | `try-1-app-model.log`: 10 tests, 0 failures, BUILD SUCCESSFUL |
| T-09 check: `DeepDiveOfferTest`, `AutopsyFormTest` | gradle, `-PrendersOnly` | pass | `try-1-app-screens.log`: 7 and 1 PASSED, BUILD SUCCESSFUL |
| T-09 check: `tools/design-lint.sh` | run on HEAD and on the commit before | fail (older than this task) | `try-1-design-lint-2.log`: exit 1, "2 count(s) above the baseline", BeforeBuyCopy.kt and InboxCopy.kt. The same 2 on main; both files are unchanged here |
| A-10: "What happened since I bought?" asks and does not save | the form in a scratch copy, typed as a user | pass | `try-1-form-1.250.png`: "Did you mean $1,250 or $1.25? Write 1250 or 1.25."; `try-1-app-own-shots.log`: save enabled false for 1.250, 1,250 and 150,500, true for 1.250,50 |
| A-12: the buying screen says it before the payment | test and picture | pass | `try-1-offer-no-value-light.png`: "This one has no estimate of what a share is worth", above the button |
| A-13: the button leads to the newest results | picture of the company page, tests | pass | `try-1-name-page.png`: "Choose another reporting period. See the latest results or explore an earlier year or quarter."; NamesSemanticsTest 30, ResearchSemanticsTest 22, 0 failures |
| break: largest letters (2x) | form and buying screen | pass | `try-1-form-1,250-large-letters.png`, `try-1-offer-no-value-2x-dark.png`: all readable |
| break: server does not send `value_estimate`, or payment already made | `DeepDiveOfferTest` | pass | `aMissingValueEstimateIsSaidBeforeThePayment PASSED`: nothing is said |
| break: a saved price of 1.234 opened again | `AutopsyModelTest` | pass | `aSavedPriceIsNeverAskedAboutWhenThePurchaseIsOpenedAgain PASSED` |

Notes
- The words about the latest results are only on the company page. In Research and in the list of a company's Deep Dives the same button says
  only "Choose another reporting period" (`ResearchScreen.kt:267`, `CompanyDives.kt:154`, `try-1-company-dives.png`).
- The picture of the form comes from a scratch copy of the app with one extra test file; nothing in the project was changed for it.
- "our cash-flow model can't work with these numbers" also shows when a number, such as the debt, is only missing at the SEC.

## Try 2
harness:verifier · 2026-12-28 23:17 UTC · branch claude/project-thread-rx15n5 · HEAD 67acb64 · changed: M harness/evidence/T-11/report.md, M harness/evidence/T-12/report.md

After main (D34) was merged in. T-12 was called T-09 before; A-16, A-18 and A-19 are the old A-10, A-12 and A-13.

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-12 check: Deno tests for `offer_preview` | `offer_preview_test.ts` | pass | `try-2-deno-offer.log`: `6 passed, 0 failed`, with "a bank gets no light for its cash" and "whether the Deep Dive can estimate what a share is worth" |
| T-12 check: `AutopsyModelTest` | gradle, `-PappTestsOnly`, with the tests named Period | pass | `try-2-app-model.log`: 10 PASSED, BUILD SUCCESSFUL |
| T-12 check: `DeepDiveOfferTest`, `AutopsyFormTest` | gradle, `-PrendersOnly`; `-PappTestsOnly` leaves these two out | pass | `try-2-app-screens.log`: 7 and 1 PASSED, BUILD SUCCESSFUL |
| T-12 check: `tools/design-lint.sh` | run on HEAD | fail (older than this task) | `try-2-design-lint.log`: exit 1, "2 count(s) above the baseline", BeforeBuyCopy.kt and InboxCopy.kt, the same two as in try 1 |
| A-16: the price question is still there | code and tests | pass | `AutopsyCopy.kt:44` "Did you mean"; `aPriceWithTwoMeaningsCannotBeSavedUntilItIsClear PASSED` |
| A-18: the no-estimate line before the payment is still there | code and tests | pass | `DeepDiveOfferCopy.kt:53-60`; `aMissingValueEstimateIsSaidBeforeThePayment PASSED` |
| A-19: the new period words are still there | code and tests | pass | `PeriodCopy.kt:14-15`: "Choose another reporting period", "See the latest results or explore an earlier year or quarter."; unchanged by the merge; NamesSemanticsTest 30 PASSED |

No new pictures were made in this try.
