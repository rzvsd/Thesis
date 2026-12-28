# The words of the app

One thing has one name, on every screen, in every alert, email and PDF. The app takes the shared words from
`ui/copy/Words.kt`, and `tools/design-lint.sh` (rule `copy-old-word`) fails when an old word comes back in a shown text.
The server takes them from `supabase/functions/_lib/words.ts`, and its tests fail when an alert uses an old word
(`_lib/testing/old_words.ts`). The two files say the same: change both.

**The main rule:** a *report* is what a company publishes. A *Deep Dive* is what Thesis writes about it. Never use one
for the other.

| Old word | New word |
| --- | --- |
| Names (tab, "your names") | Companies |
| Inbox | Alerts |
| You (the "Y" circle) | Settings (a gear) |
| Report, for a page Thesis wrote; Build report; Run a Deep Dive | Deep Dive; Get a Deep Dive; Open the Deep Dive |
| Filing, 10-K, 10-Q | Yearly report (10-K), Quarterly report (10-Q); "yearly report" and "quarterly report" after the first time |
| Revenue | Sales |
| Net income | Profit |
| FCF margin | Free cash flow margin |
| YoY, year over year | in a year |
| bps | points (100 bps is 1 point) |
| Compare names | Compare companies |
| Compare two reports | What changed |
| Scenario Stress | Stress test |
| Macro Stress; Contained, Balanced, Elevated | Market pressure; Low, Normal, High |
| DCF calculator | What is it worth? (DCF) |
| Weekly digest | Your week |
| Pulse, morning brief | Morning markets |
| War Room | Results day |
| Monitor score, Thesis score | Score, always as "6 of 8", never a bare number (D31). Its eight are "questions", because "Your checks" are the person's own |
| Intact, Improved, Weakened, Drifting, Unresolved, Watch | Holds up, Stronger, Weaker, Weaker, (no label), Needs a look |
| Thesis drift | The thesis changed |
| Contrarian alert | Price against the story |
| Your thesis, for what a Deep Dive found | The story of the company ("your thesis" is only what the person wrote) |
| Kill switch | Warning line |
| Financial health, balance sheet strength | Cash against debt (D34) |
| No warning lights are on | None of the four warning lights is on, with what the four look at (D34) |
| Freshness | How recent |
| Value discipline | Value checks |
| Conviction journal | Timeline |
| Inventories | Unsold goods |
| Accounts receivable | Unpaid bills (what customers still owe) |
| Bear case, bearish argument | The strongest argument against the company |
| Customer concentration | How much depends on the largest customers |

## A number that is not there

| Words | When |
| --- | --- |
| Not reported | the company does not publish it |
| Not available yet | Thesis does not have it (yet) |
| Does not apply | the number has no meaning here, such as growth from zero |

Never an empty cell, never a dash, never "n/a".

## The word "thesis"

It stays, and it is explained where it first matters. On the welcome pages: "A thesis is the reason to own a company.
You set the numbers it depends on, and Thesis checks them against new results." On the company page, over the box where
a person writes their own: "Your thesis is your reason to own a company. Write it here in your own words. Thesis does
not check this text: it checks the numbers you set under “Your checks”."

Thesis checks only the checks a person sets, never the free text. The score has nothing to do with it: it counts eight fixed questions (D31).

A check is one number and a line, such as "operating margin above 40%". It "holds", "no longer holds" (it did one
period earlier), "does not hold" (it did not then either, or nothing is known of then) or is "not reported". A warning line comes from the Deep Dive; a check comes from the person.

## What does not change

- Names in the code, tags, saved keys, API fields and database columns (`names`, `inbox`, `war_room`, `kill_switch`…).
  They are not shown, and renaming them would break saved data.
- The words a company or the SEC uses in a quote.
- The text inside the Deep Dive web page. It is made on the server and is a separate piece of work.
- Alerts sent before 25 December 2026. The app shows their old titles in the new words (`InboxCopy.title`).
