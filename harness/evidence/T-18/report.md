# T-18 Final test on 40 unseen companies

## Try 1
2026-12-30, not passed (first 20). Run 52787288096, $0.40. MPWR ASX NU PSA BDX FANG KDP HMC ROP VIK RVMD PRU VMC UAL MTD
CNC VRSN CQP ADM NTRS. 4 refused (BDX, VRSN, CQP, NTRS), 11 without an objection of the frozen reader, 4 with one (VIK,
UAL, CNC, ADM), ROP not reviewed. Reading the pages showed more than the reader did:

| Company | Wrong on the page |
|---|---|
| CNC | gross margin "high of 97.0%" in 2020, 7% now |
| NU | profit per share of $1,137,931 in 2019 |
| PSA | "lends to its customers, and much of this debt pays for those loans" (a storage company) |
| RVMD | "gives no operating profit" (it does, only sales are zero) |
| MTD, HMC | the reason for net profit speaks of gross profit, or of one write-down |
| MPWR, FANG, ROP | "fewer shares" beside a share count that rose (average against end of year) |
| VIK, HMC, NU, FANG, ROP | "not on record" for figures that the report has |

The other 20 were not run. These 20 are seen now and do not count again.

Free check after it: places 253 to 1,650 of the SEC's list, every fourth, 319 companies, no AI. Found and fixed for all:
impossible share counts, margins and profits per share, Heico (5-for-4 splits), Host Hotels (debt), DHT and Sabesp (free
cash flow). Debt changed for 5 of 319, each time from a part to the whole or to nothing. All 319 pages draw without an error.

Reading 26 of these pages found three more, fixed for all: sales of $0 beside a profit (Churchill Downs, 2015), "2,898% of the
profit was left as cash" where the profit was next to nothing (GlobalFoundries), and the wrong month for the end of the
fiscal year (CACI: December in the SEC's own field, June in its reports).

## 2026-12-30, before the merge of PR 260: two more kinds of wrong figure

- From the reviewer on the PR: a diluted share count that is wrong itself pushed out the right count. Now the average is checked first.
  In the 319 companies this concerns Everest (counts in thousands of thousands) and Clearway (one class of four).
- Found while checking that: the newest report sometimes repeats another year's amount for a year, by mistake. Burlington 2021 showed a
  profit of 230 million (that of 2022); three reports say 409. 13 figures of 11 companies had it, 12 were put right; at Leidos the other
  value was 0 and nothing changes.
- A profit per share far above the profit divided by the shares is left out: 2 of 319 (Main Street 2020, MDU 2016).
- After it: server 1,220 passed, worker 240, contracts 17, jobs and edge 80, 0 failed; 319 pages drawn, no error; 8 break tries clean.
- One sample of a worker test gave two years the same profit, which is that very slip. The sample now differs by one dollar; what the
  test expects did not change.
- Correction: Everest's average counts are in thousands (43,795 for 43.8 million).

## 2026-12-30, final test, second 20 of final-40: not passed

Run 52825768196, engine c1cd87ce (= main after PR 260), $0.4642. DLTR FE HAL STE USFD MDB WWD LUV WSM DD AMCR SWKS TME BG GKOS SAIL MGA
ZBRA TSEM YPF. The reader: 14 without an objection, objections on DLTR, AMCR, SWKS and SAIL, MGA not reviewed (its 40-F keeps the
figures in an exhibit), MDB refused by the number check. All 20 pages were also read in full.

- Serious, wrong main statement: SWKS (+58% shares; the cover counts a takeover after the year's end), SAIL (+598% shares; units that
  became shares at the listing), GKOS (no margin warning at -39%, found by reading, not by the reader).
- Smaller: BG (a sentence on 2024 beside the fall of 2025), "0.0 points less", "owed $0 ... would cover all of the debt".
- Judged as no error: DLTR (every figure as reported; the 2025 loss on the sale is not named beside "from $1.6B to $1.3B"), AMCR (the
  quarter is the first of its new half year; the SEC's data calls it Q1 of fiscal 2027).
- FE and TME: the SEC's data file lacks their newest reports. The newest one is not sold then (jobs/number_check.ts).
- All fixed at the root (D42) and drawn again: 319 companies, no error; 60 pages now say something else on the share count.
- Checks: server 1,223 passed, worker 241, contracts 17, jobs and edge 80, 0 failed; 8 break tries clean.
- AI spent in all: about $8.06 of $10. 40 in a row without a serious error is not reached: the count starts again at 0.

## 2026-12-30, late: one rule instead of many (D43)

The second 20 companies did not pass. A free draw of 317 more companies (places 255 to 1651 of the SEC's list, every 4th)
showed the same kind of fault in new shapes: "shares up 2,678%" (Maase), "shares down 89%" (Corporacion America Airports),
"down 83%" (Madrigal), "down 50%" (Varonis). The owner asked for a rule out of the box, not more patches.

Measured before building, on 636 companies: of 571 newest share changes that one report also gives, 161 differed by more
than 2 points from what the page showed. For sales, profit, cash flow and spending the newest year agreed in all but 1 to 5,
older years differed in about 4%.

Built: `linked.ts` in the fact pack (both copies), `unlinked` on the rows, `shares_basic`, and the Deep Dive leaves unlinked
years out in `plausible.ts`. No amount in the pack changes.

Checks:
- Report builder: 252 passed, 0 failed (11 new in `tests/fact-pack/linked.test.ts`). No existing test of `apps/` was changed
  but the list of copied files, which got longer.
- Server: 1,225 passed, 0 failed (54 ignored). Jobs, worker and ops: 80 passed. Contracts: 17. fmt, lint, typecheck clean.
- 636 real companies rebuilt and drawn: no error, no page with "undefined" or "NaN".
- Yearly figures that stay: sales 90%, net profit 95%, profit per share 94%, cash from the business 96%, free cash flow 91%.
  A share change is stated for 581 of 636 companies, the same number as before.
- Pages that failed the two tests, read again: Skyworks −2.8% (was +58%), SM Energy level (was +108%), Esco +0.3% (was
  +20.0%), Hewlett Packard Enterprise +0.8% (the other average says +9.1%), Varonis +44% since 2016 (was −50%), Madrigal
  +331% (was −83%), Exelon's history starts in 2020 (its sales no longer halve), Dollar Tree's in 2022.
- 10 tries to break it (every figure unlinked, odd names in `unlinked`, a text for a count, a pack from before): all clean.
- App build (`compileKotlin compileTestKotlin`): ok. A phone picture of Skyworks was looked at.

Not under the rule yet: cash and debt at the end of the year, and single quarters (their table lost its row for shares).
The count of 40 in a row is still 0.

## Third test, 30 December 2026, 22:20 UTC (after D43 went live)

Run 52850281477 on 20 unseen companies (`/mnt/project-files/deep-dive-engine/third-20.txt`), $0.4481.

- Delivered and read by the AI: BCS, CPNG, HBAN, CHKP, XPO, APA, MGM, VLY, AXSM, PJT, CPB, MGNI, BRO. No main figure wrong.
- Refused by the number check, so never sold: FIX, ICLR, IVZ, LION, TGS. Not read or not reviewed by the AI: ONC, FAST.
- Read again by hand against the SEC's figures (15 pages). Share changes all agree with the reports (Coupang starts
  after its listing, Magnite and Huntington show their real mergers). Three faults of wording, fixed for every company:
  - APA: "The reports of Apa name no sales" is a statement about the report that is false; the SEC's data file only
    lacks a usual sales tag. The page now asks about the profit instead.
  - XPO: "Net debt of $2.9B equals 154.9 usual years of free cash flow". Above 50 the page says "more than 50".
  - CPB (not changed): profit $99.0M beside $0.30 a share. Both stand in the report; the $0.30 is counted on $90M
    after the part of other owners. Known, open.
- Open, found here: Invesco's debt holds the debt of the funds it manages (its page is refused today for another reason).
- Counted strictly, APA's sentence is a serious error. The count of 40 in a row stays at 0.

## D44, 31 December 2026: cash and debt at a year's end, and single quarters, under the rule of D43

Measured on the same 636 companies (packs rebuilt with the rule, every page drawn: 636 drawn, 0 errors, 0 problems).

- Year ends: 238 of 6,163 cash figures (3.9%, 51 companies), 31 of 1,419 short-term investments (2.2%) and 257 of 4,045
  debt figures (6.4%, 56 companies) are named as not linked. 101 of 636 pages say less about an older year's net debt.
  Read: Dollar Tree (cash 685 then 425 for the same day: the page now compares with fiscal 2024 instead of 2015), Global
  Payments, Teleflex, Becton Dickinson, Lithia, Exelon (several firms file in one report: its debt of the year before
  cannot be read from the newest report, so the page gives the newest debt alone).
- Quarters: of 535 newest quarters, not given by the quarter's own report beside the year before: 3 profits per share
  (Bloom Energy -100, Madrigal, WBI), 2 sales, 2 profits, 1 operating profit, 13 cash flows from the business,
  17 amounts spent on equipment. Phone picture of Bloom Energy looked at: "Profit per share $0.78" stands alone.
- Checks: server 1,228 passed, 0 failed (54 ignored); jobs, edge and ops 80 passed; worker 258, contracts 17; fmt, lint,
  typecheck clean. The exam from the SEC's files: right 1,671, wrong 10, missing 29 (the rule changes no amount).

### Why 5 of the 20 pages of the third test were refused (workflow rebuild-accuracy, runs 52918832372 and 52919077296)

Five causes, one each. In none of them is our figure shown to be wrong: the check could not confirm it, and refuses.
- Comfort Systems (FIX): the quarter's cash flow page has columns for single quarters that are empty for the cash flow,
  and the check does not go on to work the quarter out of nine months minus six.
- Icon (ICLR): it restated 2024 and 2023 in its report on 2025. The page of that report is read with one column only, so
  the restated 2024 is not found.
- Invesco (IVZ): its line "Net income attributable to Invesco Ltd." is after the dividends on preferred shares (-726
  million). Ours is before them (-282 million). Two meanings of profit; the check holds to the printed label.
- Lionsgate Studios (LION): the profit per share of fiscal 2025 is -0.43 in that year's report and -1.43 in the next
  one, on other shares after the separation from Starz. The pack leaves it out, the report prints it: a main number
  without an answer.
- Transportadora de Gas del Sur (TGS): its statement has no line called net profit, only "Total comprehensive income
  ... attributable to owners of the Company", which the check does not know as the profit.
- After the reviewer's three findings (a quarter's figure is tested only against its own names in the SEC's file, a loss
  is not a profit of the same size, and the chart leaves out what the words leave out): measured again, same companies.

## Number check: more of the companies' own words (2026-12-31)
- Why: the check refused the newest Deep Dive of 30 of 148 companies at places 700-860 of the SEC's list. In 27 the
  figure stood on the printed page under words the check did not know.
- Taught (supabase/functions/_lib/figure_check/find.ts, find_own.ts): "Sales and other revenues"; the one sales amount
  above the first cost ("Collaboration revenue", "Total subscription revenue"); "Sales", excise taxes, "Net sales";
  "Attributable profit for the year"; the lower of two "Net cash generated from operating activities"; a profit per
  share under the stale heading of the share counts, with "(in dollars per shares)", and without cents in a currency
  that has none. All but three are "not sure": they can confirm an equal amount and never call ours wrong.
- Same 644 Deep Dives, runs 52925669708 (before) and 52933636890 (after): delivered 516, then 557. Newest Deep Dive
  refused for 30 companies, then 19. None went from delivered to refused, no main figure newly "different".
- Still refused, rightly: property trusts whose profit in our pack is the total with the part of other owners (AMH,
  ELS, SUI), reports with a wrong label on the SEC's page (JLL, CR), Regency without a profit per share in our pack.

## The company's own profit where others own units of its partnership (2026-12-31)
- Why: the number check refused American Homes 4 Rent and Equity LifeStyle, and it was right. Our profit was all of the
  profit (513M), the report's "attributable to the Company" is less (453M): the rest belongs to holders of units.
- Rule (fact-pack/fields.ts, partOfOthers): that part stands under other names in the SEC's file. It is taken off only
  where the same report confirms it: all of the profit, less that part and the preferred dividends, is the amount the
  report gives for the common shares (513,392 - 60,418 - 13,944 = 439,030, to the thousand).
- Measured on the 636 companies: the profit changes for 3 (American Homes 4 Rent; CubeSmart, where two such parts
  count together; Sterling Infrastructure in 2017, now the 11.6M its profit per share is counted on), no other figure
  moves. The sum must fit to the thousand: half a percent let one of CubeSmart's two parts pass for both.

## Fourth paid test (2027-01-01)
Run 53135694170 on 20 unseen companies (`/mnt/project-files/deep-dive-engine/fourth-20.txt`, places 262 to 1,670 of
the SEC's list, none in an earlier test or free draw), $0.3564. A first start (53135444573) left out the word `judge`
and cost $0.1309 without judging a page. AI money spent in all: about $9.00 of $10.
- Delivered 12: OKTA, BSX, LHX, NBIS, WSO, ALSN, CFR, FIGR, KEX, CHEF, AKO-A, HHH. Their main figures of the last three
  years and five quarters were read one by one: none is known to be wrong. Allison's "sales 121.4% higher" is right
  (a bought business); L3Harris shows no sales for 2025 (left out, not wrong).
- Refused 5. By the AI reviewer, each for a cause the report names and the page leaves out: SUNB (134M of one-time
  costs behind the margin warning), XYL (tariff refunds in the margin), FIVE (new stores in the sales growth), KRC
  (127M of gains from sold buildings in the profit per share). NVT by the number check (cash from operations, with a
  sold business) and by the reviewer (growth from bought businesses).
- Not read 3: AXS, CNO (insurers), TAL.
- Open: Howard Hughes, third quarter of 2026: profit -1.1M beside -0.39 a share (that would be -22M). Both stand on
  the printed page, so the check passes; not explained yet.
- Count of pages in a row without a serious error: 12 delivered, none known wrong. The 40 in a row are not reached,
  because 8 of 20 are not delivered.

## The page names the cause beside the change (2027-01-01, no AI money)
- Why: in the fourth test the reviewer refused four pages because a sentence gave a change without a cause that the
  reader had already found in the report.
- Changed (deep_dive_v2 story.ts, chapters_a.ts, chapters_c.ts, short.ts): a warning of a test (sales, margin, share
  count) comes with the report's sentence; so does "Earnings per share went from ... to ...", with a large one-time
  gain or cost of the year, and the sales of the newest year in the chapter on the business. A quarter's point in
  the Short version quotes both sentences of the report where it has two.
- Checked for free with the readings stored from run 53135694170: the 17 pages are drawn without a problem, and the
  sentences the reviewer named now carry the cause: Sunbelt's warning its 134M of one-time costs, Kilroy's profit per
  share the 127M from sold buildings, Five Below's quarter both sentences (more visits, and new stores).
- Not fixable this way: Xylem and nVent. There the reviewer found a sentence the reader had not picked up.
- Whether the reviewer now lets these pages through needs a paid run; none was started.

## Pages that did not come out in the fourth test: nVent, and the three not read (2027-01-01, no AI money)
- AXIS, CNO and TAL were not read because the AI service refused every question about them with "402". It sets aside
  the most each open question could cost, out of a part of the money left on the account, and long reports ask 25 to
  40 questions at once (BeOne in the third test: the same). Changed (reading/ai.ts): at most 12 questions are open at
  once, a 402 is asked again after a pause, and the service's own reason is printed. Not proven without a paid run.
- nVent: the SEC's page prints the total cash from operations under the words of the line "of continuing
  operations" (649.0, then -183.8 of what it sold, then 465.2). Ours is 465.2. The check now takes the third line as
  the total where it is the sum of the two above it in every column, and only to confirm an equal amount
  (figure_check/find_own.ts cashWithSold).
- Xylem's refunds and nVent's acquisitions: the reader did not pick those sentences up. Nothing to change and check
  without AI money.

## Fifth paid test, 20 unseen companies (2027-01-01, run 53184187015, $0.4342; AI spent about $9.43 of $10)
- Companies: GWW MLM IR OTIS BBY RBA LTM FIS UHS DECK HLI EPAM TRNO CMC GVA DOCS CAR RDN GEO VSH.
- Before the run the exam asked the AI service what the account has left (new, jobs/accuracy/exam/account.ts): enough.
- All 20 were read. The service answered 402 to 25 questions ("would exceed your available credits given your
  current in-flight requests"); each was asked again and answered. In the fourth test this left 3 companies unread.
- Delivered 14: GWW IR BBY OTIS RBA LTM FIS HLI EPAM CMC DOCS GVA RDN VSH. Main figures read one by one, none known
  wrong. Refused by the reviewer 4: MLM, UHS, CAR, GEO. Refused by the number check 1: TRNO (profit per share 2025).
  Not reviewed 1: DECK.
- What the delivered pages still leave out (objections the reviewers did not uphold, read by hand): Ingersoll Rand's
  quarter shows net profit up 174% and a margin of 37.9% without the 400.1M one-time settlement gain of that quarter;
  Fidelity National's quarter sales up 27% without the acquired Issuer Solutions (662M); Radian's sales doubled by the
  acquired Inigo; Grainger's year-ago quarter was lowered by its UK exit. All four are the same gap as GEO, MLM and
  Xylem: one-time events are read from the yearly report only, never from the quarterly one.
- Avis (CAR): the page quotes the 2.3B write-down of 2024 and leaves out the 518M one of 2025.
- 40 in a row is not reached. Next: read the one-time events of the newest quarter and of the same quarter a year
  before from the quarterly report, and show them beside the quarter's figures.

## The one-time events of a quarter (D45, 2027-01-01, no AI money)
- Built: the quarterly report is read for the one-time events of its quarter and of the one a year before, and the
  page shows the largest one beside the quarter's sales, margin and profit (DECISIONS D45).
- Checked without AI: server tests; the 20 pages of the fifth test drawn again with their stored readings, 0 problems,
  unchanged (those readings hold no events of a quarter); GEO drawn with the two events the reviewer named, put in by
  hand: the margin sentence carries the 37.6M litigation reserve of the quarter a year before, the profit sentence the
  232.4M gain on the sold prison.
- Not proven without a paid run: that the readers find these events in real quarterly reports, and what it costs.

## Sixth and last paid test, 10 unseen companies (2027-01-01, run 53188541546, $0.1990; AI spent about $9.63 of $10)
- The account held $0.45 (asked first, `balance`), so 10 companies with a cap of $0.35, not 15: NDAQ AZO STLD TW ENTG
  MTSI TYL CDE MHK WEX.
- Delivered 5 (STLD, AZO, NDAQ, ENTG, MTSI), no main figure known wrong, no objection upheld. Refused by the reviewer 2:
  TW (share count up 18% while the new shares came from exchanged units), WEX (cash above debt under "It owes more than
  it has at hand"; its investments are customers' deposits). Not read 3 (TYL, CDE, MHK): 255 answers of 402, the account
  was too low for the questions open at once.
- Quarter events (D45): the readers find them in real quarterly reports (ENTG 1, TW 4). None was large enough to be
  shown, so that sentence is still unseen on a real page.
- No more paid tests inside the $10.

## Free fixes after the sixth test (D46, 2027-01-01, no AI money)
- WEX is read as a finance company; TW's share counts before 2024 are not compared; Avis's page quotes the $518M
  write-down of 2025; the reader halves the questions open at once after a 402 and asks again up to eight times.
- Checked without AI: server and job tests; the 27 pages of the fifth and sixth test drawn again with their stored
  readings, 0 problems; 90 companies' packs built again (13 lose share years, 1 changes kind: WEX).
- Left: AutoZone's gross-margin sentence beside the operating margin (the reviewer did not uphold it); Doximity tags $0
  for equipment and $8.9M for software it builds, which we do not count as spending; TRNO, DECK and MTSI's unread
  quarter need a look at their filed pages or an AI run.

## Software as investment, and the number check on places 860-1020 (D47, 2027-01-01, no AI money)
- Software: 40 companies with such a line built before and after: capex changes in 37, no figure lost, no more
  quarters or years marked as not comparable than before. 17 pages drawn, 0 problems.
- Number check, run 53205241491 on main, 144 companies with numbers: 545 of 691 Deep Dives delivered, the newest one
  refused for 23 companies (16%).
- Shared cause fixed in the check: the company's own profit under four more wordings (Antero, Affiliated Managers, Old
  Republic, Kinetik). Fixed in the pack: Camden's sales.
- Refused and left, one cause each: profit per share not found (Pinnacle West, SK Telecom, Iamgold, Rentokil), sales with
  other income in them (Range, Frontline, Stantec gross against net), our profit with others' part in it (Flutter,
  Jefferies, Invesco after preferred dividends), Albemarle read from its comprehensive income page, Repligen and Ally
  newest quarter not found.
