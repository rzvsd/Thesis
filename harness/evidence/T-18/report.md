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
