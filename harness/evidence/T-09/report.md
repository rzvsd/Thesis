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
