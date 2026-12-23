# Today, next version: design brief (23 December 2026)

Lane: ship (one screen of the app). Approved by the owner on 23 December 2026 as "Build all of it": landscape, cards,
guess and new story.

1. **Inputs.** Company filings, sales, expected results dates, economy and world dates, the reader's own notes. No
   prices, no world news, no AI text.
2. **Direction.** Elegant finance, engraved like a share certificate: graphite or paper, Newsreader, gold. One big
   movement (the landscape), one for touch (cards), one rare (results day).
3. **Structure.** Headline and "since you last looked" · one-minute story button · landscape of dates with a fixed text
   block · company cards · busiest days · calendar, Pulse · end line.
   States: quiet, news, results out with the number, results out but the full report is still to come, no numbers, no
   companies, 1 company, more than 6, loading, offline, a company that could not be read, reduced motion, large text.
4. **Where it is.** App: `TodayScreen.kt`, `TodayLand*.kt`, `TodayCard*.kt`, `TodaySeal.kt`, `TodayStory*.kt`, rules in
   `ui/today/`. Server: `_lib/today/`, `_lib/sec/sales_quarters.ts`, contract in `docs/rebuild/contract.md`.
5. **Gotchas.**
   - A sales number arrives with the 10-Q or 10-K, not with the announcement. For a bank's fourth quarter that can be
     weeks: show "waiting for its full report".
   - Fourth quarter = year minus nine months, same tag only; otherwise a gap.
   - Never settle a guess on yearly numbers or on quarters of different length. Under 1 point is "about the same".
   - Foreign companies have no quarters: no line, guess or seal. A bank without total sales by quarter shows none either.
   - The headline must not say "quiet" while companies are still loading or could not be read.
   - Hill labels are real text for screen readers; arrows are the route without dragging.
6. **References (take / avoid).** Not Boring Weather: scrub the day / spectacle everywhere. Tide Guide: one curve, one
   "now" dot / dense bars. Dark Sky: broken line for uncertain / animated full-screen sky. Flighty: more detail as the
   date nears / equal weight for all. Economist Espresso: a clear end / filler. Wallet stacks: more of each card
   visible / hiding what tells cards apart.

Checked on pictures of the real screens (dark, light, 360 dp wide, text at 1.3 and 2 times). Still to be seen on a real
phone: how smooth the dragging is, the small vibrations, TalkBack.
