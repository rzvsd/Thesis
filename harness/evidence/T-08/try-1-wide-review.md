# T-08 wide review, try 1 (commit 3faa7bc)

Checked by drawing changed sample packs with `renderDeepDiveV2` / `points`, one page in Chromium at 360x780, and by reading
the code where it says so. No project code was changed.

## Blockers
1. **A quarter Deep Dive contradicts itself in the Short version** (`short.ts`, `points`, `pointsHtml`).
   Data: Apple sample, period 2026-Q2, quarter sales $70B against $100B, quarter loss $3B.
   - expected: the points name their period, or are about the quarter; the loss of the quarter is a worry.
   - saw: heading "Apple's sales were 30.0% lower than a year before.", then "What is good: Sales grew 6.4% to $416.2B. Net profit
     grew 19.5% to $112.0B." without "fiscal 2025". The loss is not under "What is worrying". The "Warning tests" card
     and the first pill ("Share count fell 2.2%...") name no year either. Only the big question does.
2. **A warning that is on is missing from "What is worrying"** (`short.ts`, `points`; SPEC 3.00: "tests that give a warning first").
   - a. Sales change under 0.5% (`sampleSharesPack("split_listed")`: sales level, test on).
     expected: a worry about sales / saw: "Nothing in these numbers stands out as a worry", with "Sales stayed level, Warning" in the
     tests card below. Apple with sales +0.2% against a limit of 2.1%: the sales warning is also missing.
   - b. Three-year cash below zero, newest year positive (Apple, free cash flow -60B, -60B, +5B).
     expected: a worry / saw: none about it, while the tests card says "Over three years more cash went out than came in, Warning".
     Cause: `unpaid.current >= 0`.

## Minor
3. Warnings can be cut by the limit of four. Loss-maker with a bigger loss, sales -18%, shares +76%, margin -116%.
   expected: the tests that warn come first / saw: loss, bigger loss, cash, sales; the share count and margin warnings are cut.
4. Rounding makes nonsense at the limit. Three-year cash at 79.6% of profit.
   expected: a figure under the limit / saw: "only 80% of the profit arrived as free cash, under our limit of 80%" and, in the first
   pill, "80% of the profit arrived as free cash. Our limit is 80%." Shares +0.97% (test passes):
   "Share count rose 1.0%. A rise of 1% or more would be a warning."
5. First pill with negative three-year cash. expected: a limit that fits the sentence / saw: "Over three years more cash went out
   than came in. Our limit is 80%." (80% of what is not said).
6. "!" marks are uneven in the Short version. Loss-maker with cash, free cash flow and share count not confirmed.
   expected: a figure marked in one line is marked in the next / saw: "Cash $98.0M!" but no mark on "free cash flow of -$14.0M, its
   $98.0M of cash" or on "5.9% more shares" (the header tile code marks that one); "It owes $302M more than it has, with no free cash
   flow" has none, its two sister sentences do. The full report marks header, cards and tables, not running sentences.
7. New empty paragraph. Old report without profit per share (`sampleInstitutionalReport`, `sampleSparseReport`).
   expected: no paragraph without text / saw: Financials "Second, earnings per share tell the owner's side." and nothing after it
   (the parent commit had text). Cause: the removed `else` branches in `chapters_fin.ts`.
8. The reason for no value is said more than once when only price to earnings is left (Apple without the newest free cash flow).
   expected: once (SPEC rule 3) / saw: in the price box, again in the "Price & value" verdict, and "The estimate returns once..." at its end.
9. The buying screen can promise an estimate the report lacks (code reading for the first half).
   expected: same answer / saw: `value_estimate` comes from raw SEC facts, before the number check. When the check takes out the newest
   free cash flow as "different", the drawn report has no estimate. It then blames "three straight years of positive free cash flow",
   not the removed figure (that wording is older than this commit).
10. Back does not return to the Short version. Tap "Read the full Deep Dive", then Back.
    expected: the Short version again / saw: the full report stays open, at the scroll position of the Short version (2,854 px).
11. "Would you pay for a Deep Dive like this?" can come much earlier (code reading, not run on a phone). `WouldPay.kt` counts the share
    of the visible page: 98% and 60 s. expected: asked after the report was read / saw: the end is now that of the Short version,
    3,634 px instead of 22,553 px.

## Looked at, nothing found
- `deno test` in `supabase/functions`: 1089 passed, 0 failed (53 ignored). Jobs, stories, accuracy, worker and ops tests: 69 passed. `deno check` clean.
- Callers of `value()` / `forecasts()`: only `buildChapters`, which handles null. No dead chart links, anchors or double ids in 29 drawn packs.
- The CSP hash and the share page (their tests pass). Euro pages: no dollar sign in the points, no price box.
- App bridge: "Add to note" finds "In short" as the chapter name (code reading). No scroll memory, chapter deep links or search in page
  were found for this page. PDF: the print rules hide the Short version (code reading; a run is in `try-1-measure.log`).
- Not run: gradle, a real phone, stored reports from the live server.
