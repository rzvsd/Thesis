# Before you buy — the three screens

Decision: D24 in `docs/rebuild/DECISIONS.md`. Seen by the owner on real app pictures on 2026-12-27: "Yes, put them in" (card).

- Mock-up: https://claude.ai/artifact/JBRbc5DwtRWSMFQtC6aUFe. Older than his choice "No, only how many are on": it still names
  the lights. The app is what counts.
- Pictures of the app: `BeforeYouBuyRenders` and `ShellRenders` (`shell-deep-dive-offer*`) in `design-preview`.

| Screen | What stands there | Where it comes from |
|---|---|---|
| Company page, no Deep Dive yet | how many of the four warning lights are on, and how many tests can't be done | `tests` of `GET /v1/companies/:ticker/before-you-buy`: the newest yearly numbers at the SEC |
| | one fact: the share of the largest customer, this year and the year before | `fact` of the same reply: the company's yearly report, read when a Deep Dive was made |
| | the questions with a lock | `questions` of the same reply: only what the stored numbers answer |
| Buying screen | the lights and the same questions, then sales, profit of every $100, sales years earlier | `GET /v1/purchases/deep-dive/:ticker` |
| First chapter, "Let us disagree" | the strongest argument, what weakens it, what would settle it, the work that was done | `_lib/before_buy/argument.ts` and the stored number check |

Example in the pictures: Nvidia (year to 25 January 2026, no light on, 22% against 12% a year earlier) and Microsoft (year to
30 June 2026, one light on).
