# Accuracy check: result of 2026-12-26

**Not finished: the check against live statement pages has not run.** The SEC opens those pages only for
callers with a real contact address, and none was set (answer 403). What was checked instead is below. To
finish, see `README.md`.

The counts below were made before two reviews of the code on the same day. The reviews tightened a few rules more:
which line is all the sales, the interest a lender pays, an operating profit that leaves out most of the costs, and
one mistyped old quarter. Those last changes were compared, old against new, on about 430 companies, not on printed
pages.

## Counts

| Check                                                                          | Result                                                                 |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Printed lines saved earlier, 10 large US companies, newest year                | 95 figures compared: 93 the same, 2 different                          |
| Same companies, line not among the saved ones                                  | 73 figures not checked                                                 |
| 73 companies, up to 11 years, old code against new code                        | 11,527 figures: 383 changed (113 filled in, 222 corrected, 48 emptied) |
| The same, newest year only                                                     | 1,107 figures: 42 changed                                              |
| Debt of 222 companies that also give a total of their own for 2025 (within 1%) | right before: 150, right now: 173, now empty: 3                        |
| Company page against Deep Dive, all 73 companies                               | no disagreement                                                        |

The 10 companies: AAPL, AMZN, COST, JPM, KO, LLY, MSFT, NVDA, PEP, TSLA. The other 63, among them all foreign
companies, insurers and property trusts, were not compared with printed pages.

Some corrected figures were also looked up in the companies' own releases, as quoted by a web search, and
agree: debt of J&J, Exxon, Verizon, AT&T, Boeing, Honeywell, Alphabet, PG&E, Goldman Sachs and Wells Fargo;
sales of American Express, Goldman Sachs, NextEra and Duke. Wells Fargo's 2025 sales were found only on a data
site.

## What was wrong (newest year, millions of dollars)

| Mistake                                                | Before                                                                         | Now                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------ |
| Debt left out a part due within a year                 | PepsiCo 46,351; Boeing 53,848; AT&T 134,718; Tesla 6,584                       | 49,182; 54,098; 136,100; 8,153 |
| Debt counted a part twice, or used the amount to repay | J&J 49,933; IBM 67,684; AMD 4,096; Verizon 158,591                             | 47,938; 61,260; 3,222; 158,150 |
| Debt looked like zero because of a stray zero          | Oracle 2022: 0                                                                 | 75,859                         |
| Sales were only one part of the sales                  | American Express 41,304; NextEra 25,800; Duke 31,741                           | 72,229; 27,412; 32,237         |
| Sales were missing                                     | Goldman Sachs, Wells Fargo: empty                                              | 58,283; 83,699                 |
| A bank's fees were shown as all its sales              | Western Alliance 136                                                           | empty                          |
| Money spent on plants was missing                      | Eli Lilly: empty                                                               | 7,841                          |
| Dividends or profit before tax were missing            | J&J dividends, Oracle profit before tax: empty                                 | 12,381; 19,554                 |
| A figure that is something else                        | MetLife operating income 6,137; McDonald's share count 716.4 (not in millions) | empty                          |

## Differences that remain

| Company         | Figure          | Ours   | Printed       | Reason                                                                                              |
| --------------- | --------------- | ------ | ------------- | --------------------------------------------------------------------------------------------------- |
| Tesla           | debt            | 8,153  | 8,376         | The printed line includes 223 of leases.                                                            |
| Amazon          | debt            | 68,851 | 65,648        | The balance sheet prints only the long-term line. We add what is due within a year, from the notes. |
| Caterpillar     | debt            | empty  | 43,330        | One printed line has no name in the file. Before: 36,210, wrong.                                    |
| Chevron         | debt            | empty  | 40,758        | The file gives the amounts before some was moved to long-term. Before: 43,103, wrong.               |
| McDonald's      | debt            | empty  | 39,973        | The file does not say that short-term paper is already inside. Before: 40,771, wrong.               |
| Bank of America | debt, from 2022 | empty  | 365,904       | One part may hold another. Before: 338,216, wrong.                                                  |
| Schwab          | debt, from 2022 | empty  | not looked up | Home loan bank loans stand on a line of their own.                                                  |

Seven of the 222 companies matched their own total before and no longer do. Horizon Bancorp and Flagstar are
now empty. Cintas, Carnival, Titan International, Valero and Westrock Coffee now show another amount. Valero's
includes leases, as printed. The other four were not settled: they may be new mistakes.

## Known gaps

- TSMC, Toyota and Royal Bank of Canada: the SEC's file does not hold their newest yearly report, so we show
  the year before. Canadian National: the file has no yearly numbers.
- Debt is also empty for ServiceNow, Shopify, Deere, Ford, JPMorgan, U.S. Bancorp, Cullen/Frost, MetLife,
  Berkshire, Realty Income, Plug Power, Reddit, Figma and the foreign companies except ASML.
- Verizon's spending on plants is empty: it uses a name that for many others is only a part.
- Banks, insurers and property trusts often print no gross profit, operating income or plant spending. We show
  nothing.
