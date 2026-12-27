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
