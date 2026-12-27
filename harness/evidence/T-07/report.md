## Try 1
harness:verifier · 2026-12-27 18:35 UTC · branch claude/project-thread-tw0neg · HEAD 5b7ecdc · changed: deno.lock (not mine, hash the same before and after) harness/evidence/T-04/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-07: a strong argument, a weak one, and an old report without the new facts | tests of the chapter | pass | `../T-04/try-1-server-suite.log`: `the argument, what weakens it, what settles it, and the sum ... ok`, `no strong argument is said openly ... ok`, `a Deep Dive from before it has no such chapter ... ok` |
| T-07, A-08: the evidence that weakens the argument is always there, and what to look for | tests; 3000 random companies; pictures | pass | `try-1-break-fuzz.log`: no chapter without it; `try-1-chapter-full-strong-light.png`, `-dark.png`. With none found, the text says so. Wrong for a loss: see the fail below |
| T-07, A-06: the existing tests pass | server, worker and jobs suites | pass | `981 passed, 0 failed`, `223`, `68` (`try-1-jobs-suite-agents-form.log`) |
| A-04: every count equals what the program did | `checkPack` with goods and bills of 2024 that both differ from the newest report | fail | `try-1-break-report-count.log`: expected 2 reports opened / saw 3, the same report twice |
| A-05: an honest text without a strong argument | test and picture | pass | `try-1-chapter-check-none-light.png`: "found none ... That does not make it safe". The app part is T-06, not built |
| A-07: no advice words | word check in the tests; 3000 random companies | pass | `try-1-break-fuzz.log`: no `banned` line; `try-1-mutations.log`: `the word avoid in a text -> FAILED` |
| break: two good years, then a loss | chapter drawn from made-up numbers | fail | `try-1-break-cases.log`: expected facts that fit a loss / saw "Sample loses money. ... The profit is real money: over three years free cash flow was 219% of it." |
| break: an old Deep Dive, drawn by main and by this commit | compared 3 sample packs line by line | pass | `try-1-old-deep-dives.log`: no new chapter; only two sentences in "links" differ. A report without any pack also differs; I did not look at where |
| break: a long name with tags, one customer with 100%, broken customer data | chapter drawn | pass | `try-1-break-cases.log`: tags are escaped, nothing breaks |
| break: a phone 360 wide, light and dark | Chromium | pass | `try-1-chapter-shots-3.log`: page wider than screen: false, errors: 0 |

Notes
- The double report is made in `_lib/figure_check/check.ts` (`extraReports`, one entry per figure). That is older code, but goods and bills
  make it likelier, and this chapter is the first to print the count as "Reports of the company opened".
- "The profit is real money": `argument.ts:146` does not look at a loss, `chapter_disagree.ts` has the words. 11 of 3000 random companies.
- Without the new facts an old Deep Dive opens as before, but two sentences about large customers changed for all of them. They are truer now.
- In pictures without "check" in the name the box "Research completed" is missing because my sample had no real report link.
- Not checked: whether a Deep Dive made earlier on 27 December, without this chapter, can be handed to a new buyer
  (point 4 of `../T-04/try-1-wide-review.md`).
- One commit, no red-first run. 9 deliberate mistakes in a scratch copy were all caught (`try-1-mutations.log`).

## Try 2
harness:verifier · 2026-12-27 18:49 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed: deno.lock (not mine, hash the same before and after)

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-07: a strong argument, a weak one, an old report without the new facts | chapter tests in the server suite | pass | `../T-04/try-2-server-suite.log`: `984 passed, 0 failed` |
| T-07, A-08: the evidence that weakens the argument is always there | tests; 9000 random companies | pass | `try-2-break-fuzz.log`: missing only where no argument is left. One such sentence can be wrong: see blocker 3 below |
| T-07, A-06: the existing tests pass | server, worker and jobs suites | pass | `984 passed`, `223`, `68` (`try-2-jobs-suite.log`), 0 failed |
| A-04: every count equals what the program did | same case as try 1 | pass | `try-2-report-count.log`: expected 2 / saw 2 |
| A-05, A-07: honest text without an argument, no advice words | 9000 random companies | pass | `try-2-break-fuzz.log`: no `banned word`, no `broken value` |
| break: a loss company with a big customer (30%, 75%) | chapter drawn | pass | `try-2-break-cases.log`: both are said, no sentence about the profit |
| break: a light on whose reason is unknown (slow sales, new shares, margin without gross profit) | chapter drawn | pass | same file: the light is named, no reason is made up |
| break: every free question answered, same facts | 3000 random companies | pass | `try-2-break-fuzz.log`, first part: no `UNANSWERED` |
| break: the same, goods or bills taken out | 3000 random companies | pass | second part: the chapter says what it left out. In 30 the only argument went too: "found none", with that reason |
| break: the same, operating profit, shares or equipment spending taken out | 3000 random companies, one made-up case | fail | third part: expected the light that is on / saw no light named (63), fewer than counted (307), "found none" without a reason (9) |
| break: small loss, much cash going out | chapter drawn | fail | `try-2-break-cases.log`: expected no such sentence / saw "The company has $50.0M more in cash than in debt, so it can take a bad year" at free cash flow -$900M |

Notes
- Real companies: how often each of the two happens is not known. In random ones the last is 3 to 34 of about 1000 such sentences.
- 7 deliberate mistakes in a scratch copy, one per fix, were all caught (`try-2-mutations.log`). The double report has two guards; each one
  alone is enough, so taking one away breaks no test.
- No new pictures: only texts changed.

## Try 3
harness:verifier · 2026-12-27 18:53 UTC · branch claude/project-thread-tw0neg · HEAD 8c49eb0 · changed (not committed): deno.lock (hash the same before and after), docs/deep-dive/SPEC.md, jobs/accuracy/BEFORE_YOU_BUY.md, _lib/before_buy/argument(_test).ts, _lib/reports/deep_dive_v2/chapter_disagree(_test).ts, api/features/companies/before_buy(_test).ts, harness/evidence/

| Check | How run | Result | Evidence |
|---|---|---|---|
| Open fail 2: "it can take a bad year" beside a cash drain | chapter drawn: the case of try 2, with a small profit, just under and at two years; 3000 random companies | pass | `try-3-break-cases-2.log`: `false` below two years, `true` from two years on; `try-3-break-fuzz.log`, first part: 0 (try 2: 3) |
| Open fail 3: a light, goods or bills vanish without a word | 9000 random companies with a number taken out | pass | `try-3-break-fuzz-2.log`: 7805 of 7805 times the chapter names exactly the missing numbers; every `UNANSWERED` row in `try-3-break-fuzz.log` has `says which numbers are missing` |
| T-07, A-06, A-08: tests and earlier suites | server and jobs suites | pass | `../T-04/try-3-server-suite.log`: `984 passed, 0 failed`; `try-3-jobs-suite.log`: `68 passed, 0 failed` |
| A-05, A-07: no advice words, no broken values | 12000 random companies | pass | `try-3-break-fuzz.log`: no `banned word`, no `broken value` |
| Cases of try 2 again | chapter drawn | pass | `try-3-break-cases.log` |
| break: a cash drain, and the check took equipment spending out (free cash flow then goes with it) | chapter drawn | fail | `try-3-break-spending-out-2.log`: `expected no such sentence / saw "The company has $50.0M more in cash than in debt, so it can take a bad year"` at free cash flow -$900M |
| BEFORE_YOU_BUY.md, last paragraph | against the log of run 52152577893 | pass, one part unproven | `try-3-printed-reports.log`: 412 Deep Dives; no refusal names them; no `different inventory`; all 11 `receivables` are Qualcomm, 2,671 against 4,199. The reason ("not billed yet") is not in the log |

Notes
- The failed row is minor, not a blocker: a free cash flow that is not known counts as zero (`?? 0` in `argument.ts`). The same
  happens when a company gives no equipment spending, even with cash from the business at -$900M (`try-3-break-cases-2.log`). In the run
  against printed reports no cash flow figure was taken out in 412. Fix: do not say the sentence when free cash flow is not known.
- `try-3-break-spending-out.log` is the same case without an argument: then the sentence has no place and does not come.
- Cash or debt taken out is not named (549 cases). No light and no free question rests on them; only the sentence about net cash goes.
- When the check takes out an older year, the chapter can name one light more than the free page counted (9 of 6000). The numbers of the chapter are right.
- "Some numbers are missing here" also comes when nothing in the chapter is missing because of it, for example one old year of capex. True, only wordy.
- The random-company script is the one of try 2 with the new wording, a check on the names, and a fourth part (large numbers, cash, debt).
- The run against printed reports is of commit 5b7ecdc, as the coordinator says; the log does not name the commit. SPEC 3.0 does not mention the missing-numbers text.
