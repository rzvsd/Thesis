# Before you buy: which questions can we answer?

Counted on 27 December 2026 over the 104 largest companies on the SEC's list; 100 of them could be read. Workflow
`rebuild-accuracy`, run 52149656352, input `top:1-104 --before-buy`. No AI.

| Question | Companies of 100 |
|---|---|
| **Customers:** the report gives a customer of 10% or more of sales | 22 |
| ... and the share a year earlier too | 15 |
| **Customers:** the report says no customer is that large | 13 |
| **Customers:** nothing we can use | 65 |
| **Risk pages** of both years found, of about the same length | 78 |
| ... with at least one new paragraph | 62 |
| **Unsold goods or unpaid bills** next to sales, one year | 78 |
| ... unsold goods | 65 |
| ... unpaid bills | 71 |

Not read: SKHY and CYATY (no yearly report), DTEGY and RTNTF (the SEC has no numbers for them).

## What this means
- Customers are known for 35 of 100, so this question is left out for most companies. It is never shown empty.
- Unsold goods and unpaid bills carry the first version: the numbers exist for about three of four companies. Of the
  other 22, 15 are banks and other financial companies.
- Risk pages can be compared for about three of four. A new paragraph is not yet a new risk: many are old ones written
  again. Naming the risk needs AI, which is off (see `harness/PRD.md`), so the first version does not use them.

## Good to know
- "Nothing we can use" does not mean there is no large customer. The reader refuses what is not one customer's part of all
  sales. Eight such companies were looked at one by one (run 52150135142). Examples: Lilly gives a range for three
  wholesalers together, Amgen and Gilead give parts of product sales only, Merck gives parts of unpaid bills only.
- Many reports say "Customer A" and give no name. Then we do not know who it is, and do not guess.
- The growth of goods and bills here uses a wide list of names, only to see for how many companies numbers exist. What the
  app shows follows the rules of the fact pack and can cover fewer.
- To see what the reader finds in one report: add `--marks`, for example `AVGO --before-buy --marks`.

## Unsold goods and unpaid bills against the printed reports (27 December 2026)
Run 52152577893, `top:1-100`, 412 Deep Dives. The new figures caused no refusal. Unsold goods never differed. Unpaid bills
differed for one company, Qualcomm: its data file holds a smaller amount than the balance sheet, we do not know why
(2,671 against 4,199 million in fiscal 2026). They are left out there, and nothing is argued from them.
