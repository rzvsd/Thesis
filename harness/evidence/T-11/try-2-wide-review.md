# T-08 wide review, try 2 (commit e95fe29)

Checked by drawing 61 sample packs and old reports with `renderDeepDiveV2`, the same packs with the code of `origin/main` to see what
is new, all of them in Chromium at 360x780 for length, four for taps, Back and prices, and by reading the code where it says so. No project code was changed.
"Apple" and "loss-maker" are `sampleApplePack` and `sampleLossmakerPack`.

## Blockers
1. **A year in which more cash went out than came in is not a worry when the company makes a profit** (`short.ts`, `points`).
   - data: Apple, free cash flow 130B, 130B, then -5B in the newest year; buybacks and dividends not on record.
   - expected: the newest year's negative free cash flow under "What is worrying".
   - saw: "Nothing in these numbers stands out as a worry", on the same page as the tile "Free cash flow -$5.0B, $130.0B a year
     earlier" and the note "What counts more here is how long the cash lasts. At the fiscal 2025 free cash flow of -$5.0B ...
     26.5 years". The thin old report (`sampleSparseReport`, sales $210, free cash flow -$28) says "Nothing ... a worry" too.
   - cause: the free cash flow line needs `free > 0`; the cash line needs 10 years or less, and cash on record; the debt line needs
     net debt. A negative year outside those three is said nowhere.
2. **A quarter without the same quarter a year before loses its table of figures** (`render.ts`, `withoutEmptyCards`).
   - data: Apple, 2026-Q2 with sales, loss, free cash flow, cash and debt, no 2025-Q2 (a young company, or a moved fiscal year).
   - expected: the card "The figures of Q2 fiscal 2026" with its table, as on `origin/main`.
   - saw: the whole card is gone, and with it the only table of the quarter: its cash ($30.0B) and debt ($90.0B) are nowhere on the
     page, only the net debt.
   - cause: the card's body is the "Not disclosed" box when there is nothing to compare, but its `table` is full. The filter looks
     only at the body.
3. **An old report without any full year says "fiscal -2, fiscal -1 and fiscal 0"** (`story.ts`, `notPaying`).
   - data: `{}`, the empty stored report the tests use. Rare; whether a live report is like this was not checked.
   - expected: a reason without years.
   - saw, in the box at the top: "Our cash-flow model needs three straight years of positive free cash flow. It is not on record for
     fiscal -2, fiscal -1 and fiscal 0." `origin/main` does not say it.
   - cause: `d.latest.fiscal_year` is 0 when there are no years, and 0 passes `isNum`.
4. **Six test pictures (6.5 MB) are in the commit, in a folder named `undefined/`** at the top of the repository.
   - expected: no such folder / saw: `undefined/empty-large.png` and five more, added by e95fe29.
   - cause: `break.js` was run without its second argument. No reader sees it, but after a merge it stays in the history.

## Minor
5. Paragraphs without text are still there (try 1, item 7, only partly fixed). Data: Apple with only sales on record; the empty report.
   expected: no paragraph with only its first sentence / saw: Financials "Third, the cash story is only partly on record." and nothing
   after it (`origin/main` had text). Cause: `withoutEmptyCards` takes out every sentence that points to a removed chart and keeps the
   paragraph. In the same reports the paragraphs now go "First, ... Third, ...", because "Second" is left out.
6. The text still names a chart that is gone. Data: Apple with only sales; `sampleSparseReport`.
   expected: not named / saw: Business "Operating profit is not reported either, so the margin chart stays empty."
7. Exactly at the limit (try 1, item 4, fixed only beside the limit). Three-year cash at 80% of profit: expected "at our limit" / saw
   "only 80% of the profit arrived as free cash, under our limit of 80%". Shares up by exactly 1%: expected "1.0%" / saw "Share count
   rose 1.0000%. Our limit is a rise of 1%." in the first line, the tests, Risks and Bottom line. Cause: `checkDigits` compares with
   `===`, and the sum is off by a tiny fraction, so it runs to four decimals.
8. A quarter without a year before stands under "Q2 fiscal 2026, against a year before", with only "It lost $3.0B." Expected: "Q2 fiscal
   2026". Cause: `pointsHtml` writes the name without looking at `q.before`.
9. Very large growth is missing from "What is good". Data: quarter sales $1B to $70B, profit $1M to $30B. expected: named / saw: heading
   "Apple's sales were 6,900.0% higher than a year before", and no line about the quarter. Cause: `grew` gives nothing above 500%.
10. A year that turned from a loss to a profit does not say so. Data: Apple, year before -$5B, now $112B. expected: a good point, as a
    quarter has ("It made ..., against a loss of ...") / saw: nothing about profit. Cause: only `quarterPoints` has that case.
11. "At $190.00 n/a" beside the price box when there is no value estimate but a profit per share (also for every typed price).
    expected: only the price, or the price to earnings / saw: an "n/a" that nothing explains. The "n/a" is older; "At" before it is new.
12. The price question rounds what was typed. "1.234" asks "$1,234 or $1.23?" and "999.999" asks "$999,999 or $1,000.00?".
    expected: the typed amount, as the app's form does ("$1.234") / saw: another amount. The value that is used is right.
    Cause: `grp(Number(q[1]),2)` in `client.ts`.
13. "!" marks are missing in the "Warning tests" card (rest of try 1, item 6). Data: Apple with all four warnings, figures not confirmed.
    expected: marked as above it / saw: "Operating margin was 10.0%!, under our limit" in the points, "Operating margin was 10.0%"
    without it in the card.
14. A company that burns cash and has none left. Data: loss-maker with cash $0. expected: a worry that there is no cash / saw: none, and
    the question "... into a profit before its $0 of cash runs down?" (the question is older than this change).
15. Just over five phone screens. Data: Apple with unconfirmed figures (the legend at the end counts). expected: at most 5 (SPEC 2) /
    saw: 5.03 with all four warnings on, 5.02 for a quarter. All other packs: 4.96 or less.

## The findings of try 1
| Item | Now |
|---|---|
| 1 quarter contradicts itself | Fixed: quarter and year stand under their own names, the loss comes first, the pill and tests name the year |
| 2 warning missing from the worries | Fixed for both cases, and with all four warnings on |
| 3 warnings cut by the limit of four | Fixed: loss, sales, cash, shares and margin all show (5 lines) |
| 4 rounding at the limit | Fixed beside the limit (0.999%, 79.996%); not exactly at it: item 7 |
| 5 limit that does not fit the sentence | Fixed: "Our limit is 80% of the profit" |
| 6 uneven "!" marks | Fixed in the points and the box at the top; not in the tests card: item 13 |
| 7 paragraph without text | "Second" fixed; "Third" has it now: item 5 |
| 8 no-value reason said more than once | Fixed |
| 9, 11 | Known and accepted, not looked at again |
| 10 Back does not return | Fixed in Chromium: Back gives the Short version at its old place (2,826 px), Forward the full report |

## Looked at, nothing found
- Price far outside the model ($0.01, $1, $5,000): "Under -20% a year" / "Over 40% a year", and the chapter says the same.
- Zero sales in a year, in all years and in a quarter; no year before; a skipped year; one year only; debt far above value; no debt on
  record; EUR and CHF. No "NaN", "undefined", dead links or script errors.
- A link with `#risks` opens the full report. In print the Short version is hidden and the full report shows.
- `deno test` for reports, billing and web: 279 passed, 0 failed, 11 ignored.
- App part (`AutopsyForm`, `PeriodCopy`, `DeepDiveOffer*`): read only, nothing found.
- Not run: gradle, a real phone, the PDF job itself, stored reports from the live server, the full test suite.
