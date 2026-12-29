# Accuracy check: result of 2026-12-26

The figures of 73 companies were held against the pages of their newest yearly and quarterly reports, as the
SEC prints them. The check ran three times that day (workflow `rebuild-accuracy`), with corrections in
between.

## The exam of 60 companies (DECISIONS D37)

29 December 2026, the engine as it was before the work on it: 1,651 figures right, 28 wrong, 31 empty; 35 of
60 companies without a slip.

| Figure                   | Right | Wrong | Empty |
| ------------------------ | ----- | ----- | ----- |
| Sales, profit, per share | 520   | 0     | 0     |
| Cash from the business   | 173   | 0     | 0     |
| Spending on plants       | 155   | 0     | 0     |
| Cash                     | 290   | 6     | 2     |
| Short-term investments   | 257   | 18    | 9     |
| Debt                     | 256   | 4     | 20    |

All slips are on the balance sheet. The SEC's file gives amounts by name, and the name does not say if it is a
line of the balance sheet or a part from a note: Target's 4,611 of short-term investments are inside its cash,
Coca-Cola has two lines and we took one.

## The number check of the Deep Dive (DECISIONS D22): the 500 largest companies

Run on 26 and 27 December 2026 with the workflow, five Deep Dives for each company. 40 of the 500 have no numbers in the
SEC's file: foreign companies, and a few that are new on the stock exchange (Cerebras, Honeywell Aerospace).

Exxon and Sysco have had a new number at the SEC since 2026, and their older reports stand under the old one. Both are
read as one company now (`apps/dexter-worker/src/fact-pack/successors.ts`), and all ten of their Deep Dives pass. A new case
shows as a large company without yearly numbers and with an 8-K12B in its list of filings.

| Run                       | Deep Dives | Would be sold | Refused |
| ------------------------- | ---------- | ------------- | ------- |
| Before the corrections    | 1,943      | 1,529 (79%)   | 414     |
| After the corrections     | 1,946      | 1,802 (93%)   | 144     |

After cash, investments and debt came from the printed balance sheets (D38, 29 December 2026), the 180 largest companies
were run again: 714 of 735 handed over, against 704 of the same ones before, and none refused that had passed.

- The second line puts several runs together: every company was read again after the corrections.
- Refused means that a main number differs from the printed one, or that no printed line is surely the right one. Of the 144
  that are left, 93 were not found for sure, 44 differ, and 7 had no pages or no numbers.
- Most of the first refusals were right numbers behind words that the reader did not know. Some were our own mistakes, now
  corrected. Millions of dollars, and dollars for each share:

| Mistake                                                                  | Before                                        | Now          |
| ------------------------------------------------------------------------ | --------------------------------------------- | ------------ |
| Profit held the part of other owners                                     | Medline 2026-Q1 239; Bloom Energy 2021 -193.4 | 129; -164.5  |
| Sales of a last quarter were those of the whole year                     | L3Harris 2024-Q4 21,325                       | 5,523        |
| Sales of a last quarter were worked out from a year with the wrong dates | Comfort Systems 2025-Q4 -4,624                | 2,646        |
| Sales were only what customers pay, not the whole line above it          | NiSource 2025 6,523                           | 6,642        |
| Sales of a last quarter were the whole year (a slip in thousands)        | Plexus 2026-Q4 4,961.4                        | 1,426.6      |
| Sales counted what one part of the company sells to another              | Plexus 2022 3,927.6                           | 3,811.4      |
| Sales held the tax on beer                                               | Molson Coors 2025 13,040.3                    | 11,140.8     |
| Sales of a quarter were a single payment (company page only)             | Teva 2025-Q4 1,500                            | 4,711        |
| The name of a year was one too high (six companies)                      | Take-Two, year to March 2026: 2027            | 2026         |
| Profit per share left out the part of the company that was sold          | Dell, year to January 2022, 6.26              | empty        |

- Known and refused: the sales of Republic Services, Equinor, Imperial Oil, Ares, Alcon and HDFC Bank, the profit per share of
  Regency Centers, and the cash from operations of Becton Dickinson.
- Four independent reviews tried to make the reader confirm a wrong number. What they found is closed, with tests
  (`supabase/functions/_lib/figure_check/*_test.ts`).

Found while it was made: the cash of single quarters in a Deep Dive held money that is locked away, for about one in
four companies (Plug Power 2025-Q3: 849 instead of 166; Amazon 2025-Q3: 70,464 instead of 66,922). Corrected.

## Corrected after the last run (old code against new code)

An independent review of the number check found these. The old and the new code read the SEC's files of the 647 largest
companies. The changes in years, debt and bank sales were looked at company by company; the quarters were held against
the quarters that other reports give directly. The printed pages were not opened, so the next run of the workflow has
to confirm all of it. Millions of dollars.

| Mistake                                                        | Before                                   | Now           | Changed                                      |
| -------------------------------------------------------------- | ---------------------------------------- | ------------- | -------------------------------------------- |
| A quarter was worked out from months counted in two ways       | DuPont 2025-Q4 cash from operations -700 | 87            | 143 quarterly figures                        |
| Sales held an amount that is not the company's total           | Hasbro 2025 5,366; 2024 4,746            | 4,701; 4,136  | Hasbro, 8 yearly figures                     |
| A bank's sales counted tax-free interest as if it were taxed   | U.S. Bancorp 2025 28,656; KeyCorp 7,513  | 28,540; 7,478 | 3 banks, 24 yearly and 31 quarterly figures  |
| A bank's sales were what is left after loan losses             | HDFC Bank                                | before losses | 9 yearly figures                             |
| Debt left out notes that are due within a year                 | Oracle, newest quarter 124,927           | 134,851       | 7 companies, 6 yearly and 42 quarterly       |

- All together: 47 of 116,561 yearly and 216 of 81,643 quarterly figures. Of the quarters 55 gaps are filled, 40 figures
  are now a gap, and 121 have another amount. A gap means that the reports do not give the quarter in one way of counting.
- As the numbers stood on the day of each yearly report (79,043 figures): 97 that were wrong or missing are now right, 13
  wrong ones are now a gap, and 39 right ones are now a gap.
- 117 of the 647 companies have a year that was counted anew later, 44 of them in the last five years, for example
  Becton Dickinson (2024 against 2023) and DuPont (2023 against 2022). The page no longer calls the step between them
  growth.

## Counts of the last run

| Answer                                                              | Figures |
| ------------------------------------------------------------------- | ------- |
| The same as printed (of these, 28 with the other sign)              | 2,054   |
| Printed, and we show another amount (see "Differences that remain") | 64      |
| Printed, and we show nothing (see "Known gaps")                     | 53      |
| The tool did not find the printed line: not checked                 | 277     |
| Not reported by the company                                         | 332     |

Only the two newest years and the newest quarter are compared. Older years were compared old code against new
code, over 11 years, for about 500 companies, and the large changes were looked at one by one.

## What the printed pages showed to be wrong (now corrected)

Millions of dollars.

| Mistake                                                           | Before                                                                     | Now                           |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------- |
| Debt counted the part due this year twice                         | IBM 2024 60,032; GE HealthCare 2024 10,451; Dover 2024 3,329               | 54,973; 8,951; 2,929          |
| Debt left out a printed line                                      | Western Alliance 2025 5,240                                                | 6,316                         |
| Profit held the part that belongs to others                       | Simon Property 2025 5,364; Tenet 2,367; AEP 3,696; Ford -8,162             | 4,624; 1,407; 3,580; -8,182   |
| Money spent on plants, and so free cash flow, was missing         | Verizon 2025: empty                                                        | 17,011; free cash flow 20,126 |
| Short-term investments were missing                               | Nike, IBM, Coca-Cola: empty                                                | 1,464; 830; 3,602             |
| Cash held money that is locked away                               | Chevron 2025 7,285; American Airlines 1,056; Progressive 138               | 6,293; 954; 125               |
| The same, but only in years before the last two                   | Apple 2021 35,929; Amazon 2021 36,477; NextEra 2021 1,316                  | 34,940; 36,220; 639           |
| Equity held the part of other owners in years before the last two | Exxon 2023 212,538; Berkshire 2023 567,509; Walmart to January 2024 90,349 | 204,802; 561,273; 83,861      |
| Dividends held what subsidiaries pay to others                    | Toyota to March 2025 1,259,560 (yen)                                       | 1,132,329                     |

Why older years: a report prints three years of cash flow and equity but two balance sheets. For the third
year it repeats only the wider total, and the newest report used to win.

## Corrected earlier the same day (old code against new code, newest year)

| Mistake                                                | Before                                                                         | Now                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------ |
| Debt left out a part due within a year                 | PepsiCo 46,351; Boeing 53,848; AT&T 134,718; Tesla 6,584                       | 49,182; 54,098; 136,100; 8,153 |
| Debt counted a part twice, or used the amount to repay | J&J 49,933; AMD 4,096; Verizon 158,591                                         | 47,938; 3,222; 158,150         |
| Debt looked like zero because of a stray zero          | Oracle 2022: 0                                                                 | 75,859                         |
| Sales were only one part of the sales                  | American Express 41,304; NextEra 25,800; Duke 31,741                           | 72,229; 27,412; 32,237         |
| Sales were missing                                     | Goldman Sachs, Wells Fargo: empty                                              | 58,283; 83,699                 |
| A bank's fees were shown as all its sales              | Western Alliance 136                                                           | empty                          |
| Money spent on plants was missing                      | Eli Lilly: empty                                                               | 7,841                          |
| Dividends or profit before tax were missing            | J&J dividends, Oracle profit before tax: empty                                 | 12,381; 19,554                 |
| A figure that is something else                        | MetLife operating income 6,137; McDonald's share count 716.4 (not in millions) | empty                          |

## Differences that remain

On purpose. Both amounts stand in the report:

- Profit and equity are the company's own part. Some companies print the total with other owners as the last
  line (Exxon, UPS, Duke, SAP, TSMC, Toyota, Realty Income).
- Operating cash flow includes sold businesses (GE, Honeywell).
- Cash of a bank is all its cash, not only the line "cash and due from banks" (JPMorgan, Wells Fargo, American
  Express).
- Profit before tax comes after the result of companies it owns in part (AMD, Berkshire).
- Earnings per share are kept as first reported. Bank of America 2024: 3.21, restated a year later to 3.19.
- Debt adds what is due within a year from the notes when the balance sheet prints only the long-term line
  (Amazon, Alphabet), and leaves out leases (Tesla, 223).
- The tool took a neighbouring line: Wells Fargo dividends (preferred shares only), Schwab buybacks, Figma
  profit.

Not settled:

- Beyond Meat's debt leaves out a term loan of 78. NVIDIA's short-term investments (39,065) leave out the
  shares of other companies it now prints in one line with them (51,951).
- P&G, J&J and Nike debt differ by 2% or less.
- Cintas, Carnival, Titan International and Westrock Coffee now show another debt than their own total. Not
  looked up.

## Known gaps

- TSMC, Toyota and Royal Bank of Canada: the SEC's file does not hold their newest yearly report, so we show
  the year before. Canadian National: the file has no yearly numbers.
- Debt is empty when the names in the file do not settle it: Caterpillar, Chevron, McDonald's 2025, Bank of
  America, Schwab, ServiceNow, Shopify, Deere, Ford, JPMorgan, U.S. Bancorp, Cullen/Frost, MetLife, Berkshire,
  Realty Income, Plug Power, Reddit, Figma, Horizon Bancorp, Flagstar, and the foreign companies except ASML.
- Also empty: Deere's short-term investments; plant spending of NextEra, Western Alliance and Toyota; buybacks
  and pay in shares of foreign companies (SAP, Novo Nordisk, TSMC).
- Banks, insurers and property trusts often print no gross profit, operating income or plant spending. We show
  nothing.
