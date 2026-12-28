## Try 1
harness:verifier · 2026-12-28 22:35 UTC · branch claude/project-thread-rx15n5 · HEAD 3faa7bc · changed: ?? harness/evidence/T-08/

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-08 check: `deno test _lib/reports` | run in `supabase/functions`, plus billing and web tests, fmt, lint, check | pass | `try-1-static.log`: `243 passed, 0 failed`; `try-1-deno.log`: `302 passed, 0 failed, 11 ignored` |
| T-08 check: `measure.js` on the three sample pages, 360x780 | own drawing, own run | pass | `try-1-measure.log`: apple 4.7, loss 4.3, bank 5.0 (4.97) screens, exit 0. Old code: 29.6 / 24.9 / 27.8 (`baseline.txt`) |
| A-09: at most 5 phone screens for a Deep Dive about a quarter | sample pack with quarters, 360x780 | fail | `try-1-quarter.log`: expected at most 5 / saw 5.26 (Apple sample, Q2). Loss-maker quarter 4.88 |
| A-09: at most 5 screens with a share price at filing | 8 real companies, SEC numbers, an invented price | fail | `try-1-priced-lengths.log`: expected at most 5 / saw Amazon 5.07, Disney 5.06, Tesla 5.01; the other five and the Apple sample 4.71-4.93 |
| A-09: the answer, good, worrying, DCF, key numbers, charts; full one tap away; chip and link open the full one; PDF stays full | 15 real companies without a price, 3 samples, PDFs | pass | `try-1-own-lengths.log`: all real ones 3.63-4.93, `#sources` opens the full report; `try-1-pdf.log`: 18, 12 and 16 pages, no Short version in them; `try-1-apple-short.png` |
| A-10: the page asks and shows no result until it is clear | `1.250`, `1,250`, `150,500` and five clear prices | pass | `try-1-measure.log`: "asks true, result false" for the three, "asks false, result true" for the five; `try-1-apple-ask.png`. The app part is in T-09 |
| A-11: what happened first, then the limit; a passing test is no warning | first line of 15 real companies and 3 samples | pass | `try-1-real.log`: "Share count fell 1.7%. A rise of 1% or more would be a warning."; `try-1-loss-short.png`: "Share count rose 5.9%. Our limit is a rise of 1%." |
| A-12: no value estimate is said once | text of the full page, 6 pages without one | fail | `try-1-no-value-mentions.log`: expected one place / saw the note at the top and "The estimate returns once ..." again in "Price & value" (JPMorgan, Boeing, Dropbox: profit, but no estimate). Said once for Moderna, Ford, the loss sample and the empty report |
| A-12: no empty chart | 15 real, 3 samples, 6 odd, 2 quarter pages | pass | `try-1-own-lengths.log`, `try-1-quarter.log`: `"nd":0` on every page |
| break: old, thin and empty report, euros | drawn and opened at 320 wide, double taps, back and forward | pass | `try-1-break.log`: no script errors, no sideways scroll |
| break: a very long company name | 360x780 | fail | `try-1-quarter.log`: expected at most 5 screens / saw 5.46 and 5.17 (a name of 121 letters; rare) |
| break: letters 1.6 times as large, 320 wide | same pages from the code before and from this commit | pass | `try-1-large-letters-before-after.log`: the theme button sticks out 24-53px, before as well; the long name got better (317px to 53-69px) |
| break: no scripts | page opened without JavaScript | pass | `try-1-break.log`: "full report visible true" |
| break: every test that gives a warning is among the worries | 18 real companies | fail | `try-1-failing-tests-vs-worries.log`: expected all / saw Intel's first line "Sales fell 0.5%. Any fall is a warning." with no worry about sales; Moderna and Tesla lose the margin warning to the limit of four. The "Warning tests" card does show them |

Notes, texts that can mislead
- A quarter: "What is good: Sales grew 6.4% to $416.2B" stands under "Apple's sales were 10.0% higher than a year before" and does not say that
  it is the full year. The first line ("Share count fell 2.2%") does not say it either. `try-1-quarter-short-dark.png`.
- A quarter: the tiles at the top still say "Not disclosed" for what the filing lacks (three in my sample); the tiles for a year leave those out.
- Boeing and the bank sample: "Not yet known: fiscal 2025 cannot be compared with the year before", next to "Sales grew 34.5%". Only the profit per
  share cannot be compared. The sentence is older than this change, but now it is the answer on the first screens.
- JPMorgan: the reason names four things the model needs and not which one is missing.
- Limits below zero read oddly: "Operating margin was −21.7%. −61.2% or less would be a warning." with a green OK.
- `real.ts` ran as a copy with a neutral user-agent.
- JPMorgan, full report, "Price & value": "Only the price to earnings can be compared here. It needs three straight years of positive free cash
  flow, cash, debt and a share count." "It" now points to the price to earnings, which is wrong (`try-1-no-value-mentions.log`).
- `try-1-wide-review.md` in this folder is not from this check.

## Try 2
harness:verifier · 2026-12-28 22:45 UTC · branch claude/project-thread-rx15n5 · HEAD e95fe29 · changed: only this evidence folder

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-08 check: `deno test _lib/reports` | run in `supabase/functions` | pass | `try-2-deno.log`: `247 passed | 0 failed` |
| T-08 check: `measure.js` on the sample pages, 360x780 | own drawing, own run, 7 pages | pass | `try-2-measure.log`, exit 0: apple 4.65, loss 4.27, bank 4.86, priced 4.79, quarter 4.82, quarter-priced 4.96, quarter-loss 4.51 |
| A-09: at most 5 screens, a Deep Dive about a year | 25 real companies, without a price and with 61.50 and 1234.56 | pass | `try-2-own.log`: 75 pages, longest 4.98 (Disney with a price) |
| A-09: at most 5 screens, a Deep Dive about a quarter | the same 25 with their real quarters from the SEC, without a price and with 191.20 | fail | `try-2-own.log`: expected at most 5 / saw 22 of 50 pages over: 7 without a price (Abbott and Amazon 5.16, Disney 5.14, Walmart 5.12, Tesla 5.08) and 15 with one (Abbott 5.30, Amazon 5.29). Without the "Sample data" bar of the test report still 20 of 50, `try-2-lengths-without-sample-bar.log`; `try-2-disney-quarter-short.png` |
| A-09: the parts, full one tap away, chip, link, Back, PDF full | samples and Apple with real numbers | pass | `try-2-measure.log`; `try-2-use.log`: Back returns to the Short version, also after a chip and after Forward. The PDF was looked at in print view only |
| A-09: every warning is among the worries | 181 company-years of 23 companies, as a year and as a quarter page | pass | `try-2-warnings-vs-worries.log`: `354 warnings looked at, 0 problems` (none missing, none on the good side) |
| A-10: the page asks and shows no result until it is clear | 21 typed prices on 3 real pages, with and without a value | pass | `try-2-use.log`: 1.250, 1,250, 150,500, 12.345 and "$1,250" ask and show no result, also in the full report; clear ones do not ask; `try-2-apple-ask.png`. The app part is in T-09 |
| A-11: what happened first, then the limit; a passing test is no warning | first line of 25 real companies | pass | `try-2-real.log`: "Share count fell 1.7%. A rise of 1% or more would be a warning."; a quarter page names its year: "Fiscal 2025: sales fell 0.5%. Any fall is a warning." |
| A-12: the reason for no value estimate is said once | full text of 9 real companies without one, year and quarter | pass | `try-2-no-value-mentions.log`: one note, one reason each; JPMorgan and Boeing now name the years |
| A-12: nothing else about the missing value | Dropbox with a share price | fail | `try-2-na-with-price.png`: expected only the note / saw a bare "n/a" after "At $61.50", right above "No value estimate for Dropbox". Every company with a profit and no estimate gets it as soon as there is a price (typed too). Older than this task |
| A-12: no empty chart | 125 real pages | pass | `try-2-own.log`: `nodata:0` on every page. The buying screen is in T-09 |
| break: old, thin, empty report, euros, long name, double taps, no scripts | `break.js` | pass | `try-2-break.log`: no errors, no sideways scroll at 320 wide; letters 1.6 times as large still stick out 24-53px, as before the task |

Notes
- The commit holds a folder `undefined/` in the top folder with six pictures (6.5 MB): `break.js` was run without its second argument. It should go.
- What makes a real quarter page long: two groups of points under "What is good" and "What is worrying" that wrap, and three rows for the price.
- For Apple, Disney and Starbucks my quarter is older than their newest full year, so those pages are less like real ones. The others are real pairs.
- Boeing: "What counts more here is how long the cash lasts ... about 15.7 years", while its worry is the debt. True, but not what counts most.
- A price far above the range (Tesla at 1,234.56): the white price line runs through the words "$39 to $55" (`try-2-tesla-price-short.png`).
- Intel, "Sales and net profit": the labels of the axis nearly touch (`try-2-intel-quarter-short-dark.png`).
- Company line, dates and customers on my pages come from the Apple sample; the numbers are real.
- My scripts are kept as `try-2-gen.ts.txt` and `try-2-measure-own.js.txt`.

## Try 3
harness:verifier · 2026-12-28 22:52 UTC · branch claude/project-thread-rx15n5 · HEAD 2b3f5ee · changed: this evidence folder; a merge is open in the checkout (`UU docs/rebuild/DECISIONS.md` and staged files outside `deep_dive_v2/`), not made by this check

| Check | How run | Result | Evidence |
|---|---|---|---|
| T-08 check: `deno test _lib/reports` | run in `supabase/functions` | pass | `try-3-deno.log`: `252 passed, 0 failed` |
| T-08 check: `measure.js` on the 7 sample pages, 360x780 | own drawing, own run | pass | `try-3-measure.log`, second run in the file, exit 0: 94 ok, 0 FAIL; lengths 4.27 to 4.76 |
| A-09: at most 5 screens, what failed in try 2 (real quarter pages with and without a price) | 40 real companies, 400 pages: year, three quarters, prices 61.50, 191.20, 1234.56 | pass | `try-3-own.log`: 0 of 400 over, longest 4.97 (GE, quarter with a price) |
| A-09: at most 5 screens when the pack holds the number check | the same 40 with `pack.check`, no "Sample data" bar, 191.20 | fail | `try-3-lengths-with-number-check.log`: expected at most 5 / saw 27 of 240 over. All figures confirmed: 3 of 80 (Amazon quarter 5.06, GE 5.03, Micron 5.01). One figure not confirmed: 12 of 80 (Amazon 5.11, GE 5.08, UnitedHealth year 5.04). The builder of live packs sets no price today (`price_at_filing: null` in `build.ts`), and without one only Amazon's quarter with an unconfirmed figure is over, by the pixels at the end of the log; `try-3-amazon-quarter-number-check.png` |
| A-09: chip, link, Back, full one tap away, print | samples and own taps | pass | `try-3-measure.log`, `try-3-use.log`: Back gives the Short version after two chapters; it stays full when the reader had chosen the full one. Print view only, no PDF made |
| A-09: every warning is among the worries | 400 real pages | pass | `try-3-scan.log`: `warnings looked at 439, missing among the worries 0` |
| A-10: the page asks and shows no result until it is clear | 23 typed prices on 5 real pages | pass | `try-3-prices.log`: 115 tries, 0 wrong; `try-3-ask-after-a-price.png`: the old price line goes away too. The app part is in T-09 |
| A-11: what happened first, then the limit; a passing test is no warning | first line of 400 real pages | pass | `try-3-own.log`: "Fiscal 2025: share count fell 2.2%. A rise of 1% or more would be a warning."; `try-3-ask-after-a-price.png` |
| A-12: no value estimate said once, no bare "n/a", no empty chart | 400 real pages, all visible text | pass | `try-3-scan.log`: `pages with n/a 0`, `with a repeated reason 0`; `try-3-own.log`: `nodata:0`; `try-3-dropbox-price.png`: "At $61.50" and the note. The buying screen is in T-09 |
| Wide review items 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | the same data drawn again | pass | `try-3-odd-packs.log`, `try-3-own.log`, `try-3-use.log`, `try-3-prices.log`: cash going out is a worry; the quarter's table is back with cash and debt; no years 0; no `undefined/` folder; "at our limit of 80%"; "Did you mean $1,234 or $1.234?"; "!" in the tests card |
| Wide review item 14: a company that burns cash and has none left | loss-maker with cash $0 | fail | `try-3-odd-packs.log`: expected a worry that there is no cash / saw "More cash went out than came in" but not that none is left, and still "before its $0 of cash runs down?". Rare |
| break: a profitable quarter in which more cash went out than came in | made-up pack and real quarters | fail | `try-3-odd-packs.log` (16), `try-3-own.log`, `try-3-quarters-with-cash-going-out.log`: expected it among the worries, as for a year / saw nothing. 13 of the drawn real quarters: Walmart Q1 (-1.95B, 0.42B a year before), Amazon Q3 (-34.84B), Oracle, Disney, Ford. Tesla Q2 (-1.09B) even has "Free cash flow grew 74% to $6.2B", of the year, as good. Only the tile shows it; `try-3-walmart-quarter-short.png` |
| break: all four warnings, figures not confirmed, with a price | Apple sample | fail | `try-3-odd-packs.log`: expected at most 5 / saw 5.07 (year) and 5.03 (quarter). Item 15 of the wide review, rare |
| break: old, thin, empty, euros, long name, double taps, no scripts | `break.js` | pass | `try-3-break.log`: no errors, no sideways scroll at 320 wide; letters 1.6 times as large stick out 24-53px, as before the task |

Notes
- The quarter pages use the full years that were on record when the quarter came out, so they are closer to live ones than in try 2.
- The empty report shows a bare "n/a" where the ticker goes ("This company n/a").
- A quarter that goes from no sales to sales says nothing about it under "What is good" (`09b`).
- No full year but quarters: "from the the latest fiscal year level?" (`21`). The empty report: "0 fiscal years on record. The charts below show that one year." Rare.
- A price far above the range (Tesla at 1,234.56) still runs through "$39 to $55" (`try-3-tesla-price-dark.png`), as in try 2.
- The first part of `try-3-measure.log`, `try-3-break.log` and `try-3-own.log` is a run with a wrong folder argument of the checker; the real run is below the line.
- Company line, dates and customers on my pages come from the Apple sample. Scripts: `try-3-gen.ts.txt`, `try-3-packs.ts.txt`, `try-3-use.js.txt`.

## Try 4
harness:verifier · 2026-12-28 22:59 UTC · branch claude/project-thread-rx15n5 · HEAD 0bcab54 · changed: this report only (`harness/evidence/T-08/report.md`)

Checked only: the findings of try 3, and a quick look at what the last fixes touched. The Deno suites were not run here.

| Check | How run | Result | Evidence |
|---|---|---|---|
| A-09: a quarter with negative free cash flow is a worry | 23 real quarters with cash going out, made-up packs | pass | `try-4-quarters-with-cash-going-out.log`: `quarters with cash going out 23 missing 0`; Amazon: "More cash went out than came in: free cash flow was −$34.8B" |
| A-12: a price typed on a quarter without a value estimate shows the price to earnings | typed 60 on 8 real quarter pages | pass | `try-4-fixes-and-first-line.log`: Dropbox "At $60.00 32.3x the profit per share", JPMorgan 3.0x, Boeing 24.2x; the same number as in the full report. No price box where the year has a loss or no profit per share is known (Ford, Intel, Lucid) |
| A-09: at most 5 screens at 360x780, number check on | 40 real companies, 920 pages: year, up to 3 quarters, with and without a price, figures confirmed or not | pass | `try-4-lengths-with-number-check.log`: 0 of 920 over, longest 4.97 (Amazon quarter with a price). Little room: 0.03 of a screen |
| A-09: `measure.js` on the 7 sample pages | own drawing, own run | pass | `try-4-measure.log`, exit 0: 94 ok, 0 FAIL; lengths 4.03 to 4.60 |
| "!" marks equal in the first line, the points and the tests | 931 pages compared by script, one looked at | pass | `try-4-marks.log`: `first line with a mark 290, cash points 303, not the same as the tests card 0`; `try-4-all-marks.png` |
| Very large growth in a full year | profit $1M to $112B, free cash flow $1B to $98.8B | pass | `try-4-zero-dollars-and-growth.log`, `try-4-fixes-and-first-line.log`: "Net profit went up from $1.0M to $112.0B", "Free cash flow, the cash left over, went up from $1.0B to $98.8B" |
| The same finding, its last part: free cash flow from a minus to a plus | -$5B to $98.8B | fail | `try-4-zero-dollars-and-growth.log` (`m2`): expected a good point / saw none. The tile does show "$98.8B, −$5.0B a year earlier". Minor |
| The quarter card with nothing to compare | no year before; no figure in both quarters | pass | `try-4-fixes-and-first-line.log` (`n4`, `n5`): "The figures of Q2 fiscal 2026. There is nothing to set the quarter against. Its own figures are in the table." |
| "$0 more" gone | loss-maker with cash $0 and debt $0, and with cash equal to debt ($30M each) | fail | `try-4-zero-dollars-and-growth.log` (`m3`), `try-4-fixes-and-first-line.log` (`n3`): expected no such line / saw "It owes $0 more than it has, with no free cash flow to pay it down." It left "What is good" and now stands under "What is worrying": the last branch in `short.ts` (`free <= 0`, line 216) does not check that something is owed |
| No "$0 of cash runs down" | loss-maker with cash $0 | pass | `try-4-odd-packs.log` (`14-no-cash`): "Can Example Loss Co turn sales of $83.0M into a profit?" |
| A-11: first line layout | 320, 360 and 800 wide | pass | `try-4-fixes-and-first-line.log`: "Fiscal 2025: sales fell 3.0%!. Any fall is a warning."; the dot stays round and beside the text, no sideways scroll |
| A-09: every warning is among the worries | 920 real pages | pass | `try-4-scan.log`: `warnings looked at 875, missing among the worries 0`, pages with n/a 0 |
| A-09: print view and Back | samples, 2 real pages | pass | `try-4-measure.log`, `try-4-use.log`: Back gives the Short version, or the full one when the reader chose it. Print holds the full report and the footer sentence that the Short version hides. No PDF made |
| A-10: the page asks and shows no result until it is clear | typed prices on 5 real pages | pass | `try-4-prices.log`: "Did you mean $1,250 or $1.25?" and no result. The app part is in T-09 |

Notes
- On a quarter page "32.3x the profit per share" does not say that it is the profit of the full year, while the tiles around it are of the quarter. The number is right.
- Accepted leftover, not counted: the shown price is rounded to cents after "$1.234".
- Company line, dates and customers on these pages come from the Apple sample. Scripts: `try-4-gen.ts.txt`, `try-4-use.js.txt`.

## Try 5
harness:verifier · 2026-12-28 23:17 UTC · branch claude/project-thread-rx15n5 · HEAD 67acb64 · changed: M harness/evidence/T-11/report.md, M harness/evidence/T-12/report.md

After main (D34) was merged in. T-11 was called T-08 before; A-15 to A-18 are the old A-09 to A-12. The Deno suites were not run here.

| Check | How run | Result | Evidence |
|---|---|---|---|
| The two pieces fit: Short version against the full report, warnings in the first line = points = tests | 45 real companies (8 money businesses), 1,440 pages by script; nine texts read: PNC, Chubb, Berkshire, JPMorgan quarter, Lucid, Microsoft, Amazon quarter, Boeing 2020, Intel | pass | `try-5-scan.log`: 1,320 warnings, 0 missing among the worries, 0 pages where the first line is not the first warning, 0 where the full report counts other warnings; `try-5-texts-read.log` |
| A bank or insurer never speaks of its cash, debt or a DCF as if measured | 256 pages of 8 money businesses, 4 loss-making made-up ones | pass | `try-5-scan.log`: 0 hits besides the D34 texts; `try-5-jpmorgan-quarter-short.png`; `try-5-zero-dollars-and-cash-flow.log`: the question of a losing bank has no "before its cash runs down" |
| A-18: the reason for no estimate is said once, at the top | 632 pages without an estimate | pass | the reason of each page is there once (four different reasons). `try-5-scan.log` lists 160 because the script knew two of the four; counted again by the page's own sentence: 632 of 632 once. No "n/a" in a Short version |
| Nothing contradicts, inside the full report of a quarter | newest balance sheet against the Risks chapter, 90 quarter pages | fail | `try-5-misread.log`: expected the same direction or a date / saw at the top "Net debt $66.1B", and under Risks "Amazon.Com has $54.2B more in cash and short-term investments than it owes. Debt is not where this story would break." 3 of 90: Amazon Q2 and Q3, Meta Q3. The Risks text is of the last full year; its headline does not say so (at Meta it half does), the sentence after it does (`chapters_b.ts:589`). Older than this task and than the merge; the Short version is right |
| A sentence that says something wrong | reading | fail | `try-5-misread.log`: expected "earnings per share moved" / saw "The cash paid to owners each year is in Chart 9. Last year it moved from $19.75 to $20.02." Those are the earnings per share. 82 of 180 pages (26 of 45 companies), among them the banks and insurers, Lucid, Boeing, Exxon and Pfizer (`chapters_fin.ts:213`). Older than this task |
| A-15: at most 5 screens at 360x780 | 1,440 pages: year, five years old, two quarters; no price, 61.50, 191.20, 1234.56; number check on and off | pass | `try-5-lengths.log`: over 5: 0, longest 4.97 (Amazon and Tesla quarters) |
| A-15 to A-17: `measure.js` on the sample pages | own drawing | pass | `try-5-measure.log`, exit 0: 85 ok, 0 FAIL; 3.56 to 4.60 screens. 9 fewer than in try 4, because the sample bank has no price box |
| A-16: a price with two meanings on a bank's page | typed on JPMorgan | pass | `try-5-bank-price.log`: "Did you mean $1,250 or $1.25?"; 300 gives "15.0x the year's profit per share" |
| Try 4: "It owes $0 more" | cash = debt, and both $0 | pass | `try-5-zero-dollars-and-cash-flow.log` (`m1`, `m2`): not in the Short version |
| Try 4: free cash flow from minus to plus is a good point | -$5B to $98.8B | pass | same file (`f1`): "Free cash flow, the cash left over, was $98.8B, after −$5.0B." With three other good points (`f2`) it is cut, as the list holds three |

Notes
- With cash exactly equal to debt the full report still says "It has $0 more in cash and short-term investments than it owes". True, odd, very rare.
- A quarter whose free cash flow goes from minus to plus does not say so in its points (`f3`); the full year does.
- Lucid: "The net loss shrank from $2.7B to $2.7B" in the full report. Older than this task.
- Company line, dates of the filings and customers on these pages come from the Apple sample. Scripts: `try-5-gen.ts.txt`, `try-5-scan.py.txt`.
