# T-08 wide review, try 3 (commit 2b3f5ee)

The working folder was in the middle of a merge (`DECISIONS.md` in conflict), so this looks at an export of commit 2b3f5ee in
`/tmp/t08w3`; the merge itself was not checked. Drawn: 51 sample and old reports, 24 more for length, about 17 edge cases, and 12 real
companies from the SEC data (year, quarter, with and without a price). Read and measured in Chromium at 360x780; typing, taps and Back
on some. "Apple" and "loss-maker" are `sampleApplePack` and `sampleLossmakerPack`. No project code was changed.

## Blockers
1. **A quarter in which more cash went out than came in is not a worry** (`short.ts`, `quarterPoints`). Item 1 of try 2, still open for quarters.
   - data, real: Amazon, Q3 fiscal 2026: free cash flow -$34.8B, $430M a year before.
     data, sample: Apple 2026-Q2 with free cash flow -$9B and an operating loss of 5.3% of sales, year free cash flow $120B.
   - expected: the negative free cash flow under "What is worrying", as the full year has since 2b3f5ee.
   - saw: Amazon's only worry for the quarter is "Net profit fell 2.4% to $20.7B", under the tile "Free cash flow -$34.8B". The sample
     says "Nothing in these numbers stands out as a worry", under the tiles "Free cash flow -$9.0B" and "Operating margin -5.3%".
   - cause: `quarterPoints` looks only at sales and net profit; the fix went into `points` (the full year) alone.
2. **On a quarter without a value estimate, a typed price gives no answer in the Short version** (`render.ts`, `hero`, `quarterKpis`).
   - data, real: the quarter pages of Dropbox, JPMorgan and Boeing. Type 60.
   - expected: the price to earnings, which the box promises: "Type a price to see the price to earnings", "the price to earnings follows it".
   - saw: only "At $60.00". The price to earnings (Dropbox 32.3x) is filled in only in "Price & value" of the full report, which is hidden.
     The year pages are right: they have a tile for it.
   - cause: the quarter's tiles have no price to earnings, and the fix of item 11 took away the "n/a" without putting anything there.
     On `origin/main` the page opened in full, so the number could be found by scrolling.

## Minor
3. Just over five screens with unconfirmed figures (item 15, still open on real pages). Data: 11 real companies, no sample bar, price on
   record. expected: at most 5 / saw, one figure unconfirmed: quarter pages of Amazon 5.12, Abbott 5.06, Disney 5.03, Tesla and Walmart
   5.01; year pages of Disney 5.02, Amazon 5.01. Amazon's quarter is 5.06 with everything confirmed. A long company name adds about 0.15.
   Cause: the text about the number check in the footer is about 0.15 to 0.2 screens. The sample pages are shorter, so they pass.
4. "!" marks (item 13, turned around). Data: Apple, all four warnings, nothing confirmed. expected: the same in both places / saw: the card
   says "Over three years 69% of the profit arrived as free cash!", the point above it has no "!". The first line of the page has none
   either ("Sales fell 20.0%"). Cause: `points` does not mark the `unpaid` line; `hero` does not mark `checkText`.
5. Very large growth is still missing for a full year (item 9, fixed for quarters only). Data: Apple, net profit $1M, then $112B. expected:
   a good point / saw: nothing about profit. The same for free cash flow from $1B, or from -$5B, to $98.8B. Cause: `grew` gives nothing there.
6. A quarter card that looks empty. Data: a quarter without a year before, or where no figure is on record in both quarters. expected: the
   figures, or a line that says the table is below / saw: a title and source, then only the closed "Show table". In the second case the
   title is "What changed since Q2 fiscal 2025" and no change follows. Cause: `html: ""` in `chapters_quarter.ts`.
7. The text still says a chart has what it does not have (rest of item 6). Data: Apple with only sales. expected: not named / saw:
   Financials "Net profit is in Chart 4 where it is on record", and Chart 4 has no net profit. Older than this change.
8. After the choice "$999.999" the box says "At $1,000.00", and after "$1.234" "At $1.23" with "1.2340" in the field. The value used is right.
   Cause: `two` adds a zero so that it does not ask again; the price text has two decimals.
9. "It has $0 more in cash than it owes" stands under "What is good". Data: loss-maker with cash $0 and debt $0. Cause: `net >= 0`.
10. The question "... into a profit before its $0 of cash runs down?" is still there (part of item 14, older than this change).

## The items of try 2
| Item | Now |
|---|---|
| 1 negative free cash flow is no worry | Fixed for the full year (sample, thin report, Boeing); not for a quarter: 1 above |
| 2 table of a quarter without a year before | Fixed: the table with cash and debt is back; how the card looks: 6 above |
| 3 "fiscal -2, fiscal -1 and fiscal 0" | Fixed |
| 4 folder `undefined/` | Fixed: not in the commit, and in no commit that can be found here |
| 5 paragraph without text, "First, Third" | Fixed: they count on, and none is empty |
| 6 text names a chart that is gone | Fixed for the margin chart; a like sentence is left: 7 above |
| 7 exactly at the limit | Fixed: "80% ..., at our limit of 80%", "rose 1.0%" |
| 8 "against a year before" without one | Fixed |
| 9 very large growth | Fixed for quarters, not for years: 5 above |
| 10 from a loss to a profit | Fixed: "It made $112.0B, after a loss of $5.0B the year before" |
| 11 "At $190.00 n/a" | The "n/a" is gone; on a quarter nothing takes its place: 2 above |
| 12 the price question rounds | Fixed in the question; after the choice: 8 above |
| 13 "!" marks in the tests card | Fixed in the card; now missing in one point: 4 above |
| 14 no cash left | Fixed as a worry ("More cash went out than came in"); the question is left: 10 above |
| 15 five screens with unconfirmed figures | Not fixed for real companies: 3 above |

## Looked at, nothing found
- Back and Forward after the button, chips, both switches and a link with `#risks`: the right version, at its old place.
- 1.230, 1,200, 1.000 and 100.000 ask with the right amounts; 150, 0.5, "12,5" and "1,234.50" do not ask.
- Results from 79.96 to 80.04 around the 80% limit, and 0.999 to 1.0004 around the 1% limit: number, limit and status fit.
- Company names with a full stop ("St. Joe") where charts are left out: no cut sentences. No script errors, no sideways scroll at 360.
- `deno test _lib/reports`: 252 passed, 0 failed.
- Not run: the full test suite, gradle, a real phone, the PDF job, stored reports from the live server.
