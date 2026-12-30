# Deep Dive 2.0 report spec

This file keeps the Deep Dive the same for every company: the same chapters, charts and story style, and the
same depth. It also records how the design was made and why. If code or a later redesign disagrees with this
file, change this file first, in its own PR.

- **Reference:** [`mockup.html`](mockup.html) is the approved look, on sample Apple data. Open it in a browser.
  Razvan approved it on 2026-11-24 ("this is top notch"). Published copy:
  https://claude.ai/artifact/AE3pXkwtuwx8EMgsstJNca. Plan doc: https://claude.ai/artifact/CSQNcqDzC7u2rPzpK8AJ3x.
  Where the mockup and this file differ, this file wins. Section 11 lists the known differences.
- **Status:** design approved. The build phase is not picked yet (section 10).
- **Owners:** this file belongs to the Deep Dive redesign thread (`docs/**` is M5's path, cleared with the
  coordinator for this PR). The code it touches belongs to:
  - M2: reuse and runner (`supabase/functions/_lib/jobs`, `jobs/deep-dive`).
  - M3: filing period and precompute (`ticker_coverage`, `_lib/evaluators/precompute.ts`, `rebuild-daily.yml`).
  - M1: validator and share page (`_lib/reports`, feature `web`).
  - M4: PDF (`jobs/pdf`).
  - The report generator is `apps/dexter-worker`, which no milestone owns yet.

  See `docs/rebuild/OWNERSHIP.md`.

## 1. Rules that never change

1. **One report per company per filing.** After a new periodic filing, the daily precompute builds the report.
   If no precompute has run, the first request builds it. Every later request, from any customer, gets that same
   stored report until the company files again. Two customers never see two different reports for the same
   company and filing.
   - Periodic filings are 10-K, 10-Q, 20-F and 40-F, and their /A amendments when the financial statements
     change. 8-K, 6-K and NT filings never start a new report.
   - One report covers every share class of a company. Each class's ticker leads to the same report.
   - **How the code does it** (M2, PR #115, merged 2026-11-24):
     - The fingerprint is `TICKER|schema_version|period` (`deepDiveFingerprint` in `_lib/jobs/service.ts`). On
       lookup the period comes from `ticker_coverage.latest_period`. On store it comes from the report's
       `historical_context.latest_period`, with coverage only as a fallback, so a filing that lands mid-run cannot
       relabel an older analysis.
     - A report with a known period is reused for any customer until the fingerprint changes. Reuse also stops
       at a safety cap of 4380 h, about 6 months (`DEEP_DIVE_PRECOMPUTE_FRESHNESS_HOURS`), for user runs and
       precomputes alike.
     - With no period the fingerprint ends in `LATEST_UNKNOWN`, and reuse stays at 24 h
       (`DEEP_DIVE_REUSE_FRESHNESS_HOURS`). That is why the report check refuses a Deep Dive without a period.
     - One run per ticker. When another customer's run for the same ticker is open, a new request starts no run.
       Its job gets `jobs.follows_job_id`, answers 202, and receives a copy of the report when the run completes.
       If the run fails, the followers fail with its message. Followers use no dispatch slot.
2. **Frozen at the filing date.** The report's as-of date is the date of the filing it reads. Nothing in a stored
   report is recomputed or refreshed later. This includes the price parts (Razvan, 2026-11-24). The price action
   chapter shows the trading month that ends on the filing date. Events and guidance stop at that date.
3. **The price box.** It opens at the closing price on the filing date (`price_at_filing`, stored with its date).
   The reader may type another price, and the price to earnings follows it in the browser. Nothing is stored. The stored
   story quotes only `price_at_filing` ("at the $N close on 30 Oct 2025"). Without a licensed price feed there is no
   `price_at_filing`. Then the box opens empty ("Type a price").
   **No value per share, no forecast (D37).** A Deep Dive does not say what a share is worth and does not say how sales or
   cash will grow. They return only for kinds of companies where the model has passed the exam of D37.
   **A price with two meanings is never guessed (D36).** "1.250" is 1,250 dollars to one reader and 1.25 to another: the
   box asks "Did you mean $1,250 or $1.25?" with a button for each, and shows no result until one is picked.
   **Without a profit per share** there is nothing to set a price against: the box is gone, and in its place stands how long
   the cash lasts when the company uses more than it earns.
4. **Same order for every company, nothing empty.** "Let us disagree" (section 3.0) and the 13 chapters always come in the same
   order. A card without data is left out with the words that point to it, and so is "Price" when
   there is no profit per share (D29, D37). A single missing number inside a table or a sentence still says "Not disclosed".
5. **Every number has a source.** Each figure in a chart or a sentence comes from a fact-pack field (with its
   source and date) or from a derived field the template computed and stored under `derived.*`. Section 7 has
   the exact check.
6. **Describe, never advise.** No buy, sell or hold. No ratings, no price targets, no "you should". The footer says
   it is a research summary, not financial advice. Section 4 has the banned words.
7. **One renderer.** The share link, the app screen and the PDF show the same HTML+SVG page from one chart kit,
   and the PDF is printed from that page. Razvan added the app screen to rule D3 (`docs/rebuild/DECISIONS.md`) on
   2026-11-24: the app shows the page in a WebView from `GET /v1/reports/:id/page`. It keeps its native screen as the
   fallback (offline, a failed load, sample reports, the offline copy of a report) and as a "Classic view" the user
   can pick; that screen is the one exception to this rule.

## 2. Page layout

From top to bottom (see `mockup.html`):

| Part | What it holds |
| --- | --- |
| App bar | Brand, ticker, sample pill (only on sample data), theme switch (auto, light, dark) |
| Header (dark) | The filing in the eyebrow ("from the 10-K for fiscal 2025", or "from the 10-Q for Q2 fiscal 2026"), company name, exchange, sector, city, fiscal year end; the test closest to its limit (what happened first, then the limit: "Share count fell 2.2%. A rise of 1% or more would be a warning."); evidence pill and a two-line thesis (full report only); the price box; six key numbers; the reading switch (Short version, which opens first, or Full report) |
| Chapter chips | A sticky row with one chip per chapter. The chip for the chapter on screen is highlighted |
| Short version (3.00) | What opens first, at most 5 phone screens |
| Chapters | "Let us disagree" (3.0), then the 13 chapters below |
| Footer | As-of date (or sample note) and the "not financial advice" line |

Each chapter has the same anatomy:

1. **Kicker:** chapter number and name ("07 · Price & value"), phase badges, source line.
2. **Headline (h2):** names the topic, for example "How Apple makes money".
3. **Verdict:** one bold claim sentence, then one to three plain sentences. Sources uses one plain sentence.
4. **Story:** two to four paragraphs (section 4). Bottom line and Sources have none.
5. **Cards:** one to seven. Every titled card gets a number ("Chart 12") and a title.
   - Chart cards also get a subtitle with units, a legend when there are two or more series, a source line and a
     "Show table" button.
   - Text, chip, stat, scan and list cards may leave these out.
   - The Sources table card has no title and no number.
6. **Upshot:** one to four short sentences that start with "The upshot:" and name what to watch next. Sources has none.

Wide screens show two cards per row, and phones show one. Cards keep their own height (`align-items: start`).

## 3. The chapters

**A chapter or card is on the page only when its data is there (D26).** The table below is the whole plan; the reader never
sees what is still to be built. Today there is no 03, and 04 only for a Deep Dive that holds names.

| # | id | Chip | Verdict answers | Cards (chart type) | Phase |
| --- | --- | --- | --- | --- | --- |
| 01 | `summary` | Summary | Good business? | Scorecard (meters, 0 to 10); what changed since the last filing (up, down, watch list) | 1 |
| 02 | `business` | Business | How does it make money? | Sales by product (donut, five largest plus Other); product sales over five years (stacked columns); gross margin by type (lines) | 2 |
| 03 | `countries` | Countries | Where do sales come from, where is it made? | Sales by region (ranked bars); regions over five years (lines); country exposure table with economic outlook and currency; where it is made (chips); legal entities by country (ranked bars) | 2 |
| 04 | `links` | Customers & suppliers | Who depends on whom? | Network map (radial on wide screens, flow on phones); who depends on the company (ranked bars); sales channels (segment bar) | 2, then 4 |
| 05 | `owners` | Owners & people | Who owns it, what do insiders do? | Ownership mix (segment bar); top holders with change on the quarter (ranked bars); insider sales by month (columns); board, pay and gatekeepers (chips) | 2 |
| 06 | `financials` | Financials | What happened over 11 years? | Sales and net profit (columns); EPS bridge from last year to this year (waterfall); margins (lines); free cash flow against profit (lines); buybacks and dividends (stacked columns); share count (line); cash against debt (columns) | 1 |
| 07 | `value` | Price | What does the price buy? | The price against the profit per share (table) | 1 |
| 08 | `action` | Price action (built with closing prices only, section 5) | What did the price do in the month to the filing date? | Daily candles with drawings; volume; the month in numbers (stat grid); pattern scan; prices the chart marked; rules of thumb | 3 |
| 09 | `forecasts` | Forecasts | Left out since D37 | None, until a model passes the exam of D37 | - |
| 10 | `risks` | Risks | What could break the thesis? | Debt coming due (columns); kill switches with status; risk factor changes (chips) | 1, then 4 |
| 11 | `events` | Events | What happened, in order? | Filings in the year to the filing date (timeline with 8-K item codes) | 2 |
| 12 | `bottom` | Bottom line | Does the story hold? | What would prove this story wrong (four numbered items, one per kill switch) | 1 |
| 13 | `sources` | Sources | Where does each number come from? | Source, licence, cost, phase and coverage for each part (table) | 1 |

**3.00 The Short version (D36).** `short.ts` draws it from the chapters and values of the full report, so the two
never disagree: the first chapter's answer, the big question with its answer, what changed (at most six points, without saying
what is good or bad, each with the company's own reason below it when its report gives one; on a quarter: the quarter
against a year before, then at most three points on the full year under its own name; cash that runs out is never cut), at most six more key numbers (three on a quarter), sales with net profit and free cash flow in small charts
(first the quarter, when the Deep Dive is about one), and the warning tests. A part without data is left out. The
switch, a chapter chip and a link to a chapter open the full report. The choice is not kept: every Deep Dive opens
short. The PDF always holds the full report without the Short version. Back from the full report leads to the Short
version again. A number close to its limit gets enough decimals to see on which side it is.

**3.0 "Let us disagree", before chapter 01 (D24).** It opens every Deep Dive made since 27 December 2026; older ones stay as
they were. No AI. Its parts, in order:

1. **Research completed:** reports opened, numbers checked against them, years read. Only counts of the stored number check.
2. **The strongest argument:** one, picked by fixed rules, with its numbers. Others that also hold follow in one sentence; every
   other warning light that is on follows with its reason, when the numbers tell it.
3. **Why this argument could be wrong:** up to three facts of the same pack that speak against it. None: the text says so.
4. **What would settle it:** the line of the next report to look at.
5. **Unsold goods and unpaid bills beside sales,** when the report has them. One too small to matter gets a sentence that says so.
6. **What if the largest customer orders a fifth less?** Only when the report gives a customer's share. A sum, not a forecast.

With no strong argument the chapter says that the numbers gave none, and names the closest test. It never says a company is
safe. A figure the number check took out is never used; the chapter
names it. A quarter's Deep Dive argues with the newest full year, and says so.

**3.1 Industry variants.** Each swap keeps the same card slot, chart type and title pattern, so no company gets a
thinner chapter.

| Industry (SIC) | Swaps |
| --- | --- |
| Banks (6020-6099) | Gross margin becomes net interest margin. Free cash flow becomes net income against dividends. Cash against debt becomes loans against deposits |
| Insurers (6311-6411) | Gross margin becomes the combined ratio where it is tagged, else the loss ratio |
| REITs (6798) | EPS becomes FFO per share. Free cash flow becomes FFO against dividends |

**3.2 Fixed choices.**

- **Segments:** the five largest plus Other. A one-segment company shows its revenue breakdown note, or else
  "Not disclosed: one reported segment". Renamed segments are charted under the latest names, with a footnote.
- **Ranks:** against the company's own index (S&P 500, 400 or 600), or else all US-listed filers for the same
  quarter. The subtitle names the group.
- **Peers:** the 7 companies with the closest revenue in the same 4-digit SIC. Widen to 3 digits if fewer than 4
  are found.
- **Kill switches** belong to the report, not to a user: the label is "Kill switches". Every report has exactly
  four, picked by fixed rules, using the first that has data:
  1. Sales growth of the largest segment or the company, at half its 5-year rate.
  2. The main margin of the industry variant, at its 5-year low.
  3. The change in the largest region or customer, at -10%.
  4. A leverage or share-count measure, at the worst year in 10.

  Thresholds are stored fields. A user may follow a switch in the app, and that never changes the report.
- **"What changed"** and "risk factor changes" compare with the previous periodic filing's fact pack, not the
  previous stored report. With no prior filing they show "Not seen: first filing on record".
- **Foreign filers:** use `ifrs-full` tags when `us-gaap` ones are missing. Show amounts in the reporting currency,
  with its code in every subtitle. Per-share values are converted to the trading currency at the filing-date rate
  and adjusted by the ADR ratio. Both the rate and the ratio are stored fields.
- **When the latest filing is a 10-Q:** the 11-year charts use fiscal years, and the latest-year figures and
  ratios use trailing twelve months, labelled TTM.

## 4. How the text reads (the story style)

Razvan asked for "a more verbose detail on the sections ... like a story". The model was a sell-side outlook
report he shared. We kept its techniques and left out its house voice and its advice.

- **Verdict:** a claim, not a label, for example "iPhone is half of sales, services is the growth engine."
- **Paragraphs:** two or three per chapter (four in Price action), each about 60 to 110 words. Each opens with a
  short bold topic sentence ("Services is the quiet engine."). Openers such as "The first reason...",
  "Second, ..." and "But this understates..." are used where they fit, and adversity comes before outcome.
- **Numbers:** every number is set against something (last year, 2015, peers, the total) and explained in plain
  words ("about four dollars in every five").
- **Chart pointers:** paragraphs point to charts as "Chart N". The renderer numbers the titled cards in page order
  and fills in the references. A reference only points to a card in the same chapter.
- **Upshot:** names a condition or number from the report to watch, for example a kill switch threshold.
- **Big question:** the summary ends with one question that follows from the data, for example "Can services and
  buybacks keep earnings per share growing while iPhone barely grows and China shrinks?" The Bottom line chapter
  answers it and lists what would prove the answer wrong.
- **Banned in text and labels:**
  - Advice and rating words: buy, sell, hold, accumulate, overweight, underweight, outperform, undervalued,
    overvalued, cheap, expensive, upside, downside, target, entry, exit, stop, opportunity, attractive, bullish,
    bearish.
  - Style: em dashes, exclamation marks, jargon without a plain explanation, invented history ("as we have long
    said"), and current-events claims without a dated source.
  - Empty table cells show "n/a" or "Not disclosed", never a dash.

**How the text is made.** Each paragraph is a template with slots, and each slot names a field, for example
`services_sales_fy`, `services_growth_pct` or `total_growth_pct`. The template picks its words from the data:
grew or shrank, faster or slower. Fixture mode (no model) still produces the full story. In Phase 4 a language
model may reword the filled text. The output is rejected if it contains a number that is not in the input, or
drops one that is.

## 5. Price action chapter (rules)

**What is built (D28, 2026-12-28).** One card, `pa-action`, first in the chapter "Share price". It uses only the closing
prices of the SEC's files, so there are no candles and no volume. Code picks everything from the company's own prices, with
no language model. The rules for daily candles further down stay as the plan for the day there is a feed for them.

1. **The month** (`_lib/sec/price_month.ts`, `month_action.ts`): the 21 trading days that end the day before the report.
   Needs 12 of the 21 prices, no hole of more than 4 days, and a last price at most 2 trading days old.
2. **Else the year** (`_lib/sec/price_year.ts`, `year_action.ts`): the last known price of each month, 13 months. Needs 11
   of them and a last price at most 14 days old.
3. **Else one sentence:** the prices may still come (up to 45 days after the report), or too few are known.

Both show the chart, "What we see", "The prices that matter" and "What would need to happen", with one price above and one
below. Under the year come up to four **price action ideas** (`_lib/sec/price_ideas.ts`, `year_ideas.ts`), each with its
drawing: breakout, double top or bottom, second try that fell short, failed breakout, steps, three pushes, a price it keeps
coming back to, first and second move, one very large month. An idea is shown only when the prices have it. The card says
that these patterns describe the past and that prices moved by chance show them too. Section 4 holds for every word.

**The plan for daily candles**

Razvan asked for a one-month price action section that uses "some (not all)" of the details from Al Brooks's
"10 Best Price Action Trading Patterns", with the patterns drawn on the chart. The rules below are the chosen
subset. Code computes them from daily bars, with no language model, and the text only describes them.

**Data.**
- 21 regular-session daily bars (open, high, low, close, volume). The last bar is the last session that closed at
  or before the filing's EDGAR acceptance time.
- 20 earlier closes warm up the 20-day average. Seed it with their simple mean, then apply the exponential
  update with k = 2/21.
- Prices are split-adjusted but not dividend-adjusted.
- Chart the share class with the highest 20-day average dollar volume (the ADR for a foreign filer), and name it
  in the subtitle.
- Prices need a licensed feed that allows display (Phase 3).

**Definitions.**
- **Swing high:** a bar whose high is above the highs of the 2 bars on each side. A swing low is the mirror case.
- **Near:** within 0.25 × ATR(14), or within 1% of price when there are fewer than 14 bars.
- **Box (trading range):** at least 5 bars, each overlapping the one before it, with at least two tests of the top
  or the bottom. A test is a high or low near the edge that closes back inside.
- **Push:** a swing high above the previous swing high, or a swing low below the previous swing low.
- **Average body:** the mean body size of all window bars before the bar being judged, with at least 5 bars.

**Scan rows** (seven, in this order):

| Check | Rule | Statuses |
| --- | --- | --- |
| Trend | Swing highs and lows rising or falling. Strong when at most 1 of the last 15 closes is on the wrong side of the 20-day average | Strong up, Strong down, Up, Down, Not seen |
| Breakout | A close beyond the box, with a body at least 1.5 × the average body and a close in the outer quarter of the bar's range. Report the body and volume ratios | Found, Not seen |
| Breakout test | A later bar comes back near the breakout level while closes stay beyond it | Held, Not seen |
| Measured move | Breakout level plus the box height. Report how far the high came from it | Near, Watch, Not seen |
| Climax run | Bars in a row with no lower low (or no higher high). 10 or more is a climax | Climax, Not stretched |
| Wedge | Three pushes in one direction. Two pushes is "Watch" | Found, Watch, Not seen |
| Failed breakout | A close back inside the box after a breakout | Found, Not seen |

The box is an input to these checks and a drawing, not a scan row. "Prices the chart marked" is its own card:
the measured-move level, the month high and low, the 20-day average and the breakout level.

**Drawings:**
- the shaded box, with its height and the box floor as a dashed line;
- the breakout level as a solid line;
- a dashed trend line through the swing lows (or highs);
- the 20-day average;
- the measured-move level, with a "+$N" arrow;
- lettered marks (A, B, C, ...) that a key under the chart explains.

Up days are blue (`--s4`) and down days clay (`--s5`). Phones keep the drawings, use shorter labels and drop the
trend-line label.

**When a pattern is missing:**
- **No box this month:** Breakout, Breakout test, Measured move and Failed breakout say "Not seen: no trading range
  this month". The chart draws the candles, the 20-day average and the trend line (if Trend is found). The story
  uses the trend wording. The levels card lists the month high, month low and 20-day average.
- **5 to 20 bars** (recent listing): draw what exists. Pattern rows say "Not seen: only N trading days since listing".
- **Fewer than 41 bars:** no 20-day average, with the reason.
- **No price data or no licence:** keep the chapter and its cards, and show "Not disclosed: no licensed price data
  for this date" in each. The P/E history and 52-week rows in chapter 07 say the same.

**Wording:** call it the "measured-move level", not a target. State the base rates from the book as constants:
- about 4 in 10 early reversal patterns are followed by a real reversal, and about 6 in 10 after a strong breakout;
- about 3 in 4 rising channels break their lower trend line;
- markets tend to try things twice.

Credit the rules to Al Brooks, and say plainly that the chapter describes the chart and is not a trading signal.

## 6. Chart rules

- **Chart type follows the data's job:**
  - columns for amounts over years;
  - lines for rates;
  - ranked bars for shares;
  - a donut only for six parts or fewer;
  - a range chart for value;
  - a grid for sensitivity;
  - a waterfall for a bridge.
- **Marks:** one y-axis per chart, never two. Thin marks and 4px rounded bar ends (3px on the narrow daily volume bars).
- **Titles:** the card title is a conclusion sentence ("Share count down 35% since 2015"), and the subtitle gives
  the units.
- **Labels:** label only the latest value, except bridges (label every step) and the one bar a title is about (the
  breakout day's volume). Labels over marks get a halo in the card colour. Year ticks are counted back from the
  last year so the spacing stays even.
- **Interaction:** every chart has a hover or tap tooltip. Charts drawn from a data series also have a "Show
  table" view and a source line.
- **Colour:**
  - Palette in fixed order: gold, plum, sage, blue, clay, teal (`--s1` to `--s6`), validated for colour-blind
    readers in light and dark.
  - Light mode uses the report paper tokens (`docs/pulse-report/DESIGN.md`), and dark mode the Android app tokens.
  - Faded marks mean "needs phase 3".
- **Phones:** no horizontal scroll at 360px, and tables become stacked label and value blocks.

## 7. Same depth for every company

- **Fact pack:** one per company per filing, built by jobs before anyone asks, from the same sources for every
  company:
  - SEC company facts, XBRL notes, 13F, Forms 3/4/5, 13D/G, proxy and 8-K;
  - World Bank and GLEIF;
  - later, licensed prices.

  A Deep Dive only reads the fact pack, calculates and draws.
- **Coverage score:** each report counts how many of its fields were filled, and shows the gaps in Sources.
- **Report check** (to build with Phase 1). It refuses to store a report unless:
  - all 13 chapters are present with a verdict, chapters 01 to 11 also have a story and an upshot, and Bottom line
    has an upshot;
  - the filing period is known (no `LATEST_UNKNOWN`);
  - every number in the text passes one of these:
    - it equals a fact-pack field;
    - it equals a `derived.*` field after rounding to the shown precision;
    - it is in `REPORT_CONSTANTS`: form and 8-K item codes, fiscal-year labels, "Chart N", "20-day",
      "S&P 500/400/600", and the base rates in section 5.

    Word fractions ("four in five", "twice") must come from a field.
  - every "Chart N" points to a titled card in the same chapter;
  - no banned word, em dash or exclamation mark appears.

  It sits beside `assertIncomingAnalysisReport` (`supabase/functions/_lib/reports/validation.ts`, owned by M1).
  Changes there go through M1 or the coordinator.
- **Golden set:** about 10 very different companies are rendered on every change: a mega cap, a bank, a REIT, an
  insurer, a small loss-maker, a foreign filer, a recent IPO, a one-segment company and a many-segment company.
  Each is checked at 360, 390, 760 and 1000px, in light and dark, for:
  - no horizontal scroll;
  - no page errors;
  - no overlapping labels (text box check);
  - no empty cards.

## 8. Limits from the live runner (M2)

- **Storage and version:** the report body goes to bucket `report-artifacts` and must pass
  `assertIncomingAnalysisReport`. A new report shape needs a new `schema_version`, and any change to that string
  changes the fingerprint. The hard-coded `"2.0"` must change at the same time in two places, or nothing will be
  reused:
  - the reuse lookup in `_lib/jobs/service.ts` (M2);
  - the precompute planner in `_lib/evaluators/precompute.ts` (M3).

  Add the new shape checks to the validator (M1).
- **Run time:** a user-run Deep Dive, including claim, install and build, must finish within the workflow's
  10-minute timeout (`rebuild-deep-dive.yml`). The sweeper fails a job at 10.5 minutes.
- **Daily cap:** user dispatches share a global cap of 15 per UTC day (`DEEP_DIVE_DAILY_CAP`), and re-dispatches
  count. Precomputes run in sequence inside the daily precompute job and do not use that cap.
- **Completion effects:** they read report fields in `supabase/functions/_lib/jobs/effects/`:
  - kill switches;
  - contrarian anchor;
  - name relationships;
  - monitor snapshot;
  - conviction journal;
  - filing alerts.

  Keep those fields.
- **Fixture mode:** it stays the default until Razvan sets a model budget (AGENTS rule 11). Live Deep Dives return
  the fixture report today.

## 9. How the analysis stays thorough

Depth comes from data and fixed rules, not from a good run:
- every company gets the same fact pack;
- the same chapter list and the same templates;
- industry variants instead of empty cards;
- fixed rules for peers, ranks and kill switches;
- the report check and the golden set before any change ships.

A language model can make the wording richer in Phase 4. It never decides what goes in the report, and it never
adds a number.

## 10. Open decisions

| Decision | Status |
| --- | --- |
| Which phase to build first | Card posted 2026-11-23. Recommended: Phase 1 with Phase 2 data jobs alongside |
| Licensed prices (price box default, price action, P/E history) | Needs a quote and Razvan's OK. No free plan allows display to paying users |
| Model budget for Phase 4 | Not set, so fixture mode stays |
| App screen shows the web report | Not allowed by D3 today. Needs a new decision from Razvan |
| Reuse until the next filing; one open job per ticker | Done: M2 PR #115, merged 2026-11-24. Live after the next rebuild deploy |
| Header stance pill | The mockup shows "Stance: Neutral, watch margins". Under rule 6 it becomes a plain summary of what to watch, with no rating words. Confirm with Razvan when building |

## 11. Where the mockup differs from this file

The mockup was approved for its look. Build from this file where they differ:
- **Dates:** the sample dates come from before rule 2. The price month (18 Sep to 16 Oct 2026), the events up to
  30 Jul 2026 and the 30 July guidance all fall after the fiscal 2025 filing.
- **Price box:** it opens at an example price of $191 with a note about live prices, not at `price_at_filing`
  (rule 3).
- **Labels and symbols:** "Your kill switches", "a kill switch you can turn on", "Measured-move target", "Levels to
  watch", the stance pill, a dash in the Americas currency cell and a "!" watch icon.
- **Missing table views:** some chart cards have no "Show table" or source line (scorecard, channel and ownership
  bars, P/E line, heat grid).

## 12. How this design was made

1. **2026-11-23.** Razvan asked for an elegant, clearly sectioned Deep Dive with many charts:
   - past years and forecasts;
   - countries, customers, suppliers and stakeholders;
   - price analysis;
   - free data where possible.

   The audit of the rebuild branch found PDF overlaps, a cramped phone layout, lost non-English characters and a
   silent wait.
2. Free-data licences were checked:
   - SEC data is free.
   - World Bank is CC BY 4.0.
   - IMF needs permission.
   - OpenSanctions is non-commercial.
   - No free price plan allows display.

   The plan doc has the full list.
3. A working mockup was built on sample Apple data:
   - a chart kit and a validated palette;
   - screenshots at phone, tablet and desktop widths in both themes, with each overlap fixed before publishing.
4. **2026-11-24.** Razvan asked to keep the exact format and add a one-month price action chapter with the patterns
   drawn, plus more verbose, story-like text.
   - The text was written chapter by chapter.
   - A separate reviewer checked every number against the data.
   - A final review looked for layout defects and for contradictions between chapters.
5. Razvan then set rules 1 and 2: one shared report per filing, frozen at the filing date, including the price parts.

## 13. What Phase 1 built (2026-11-24)

Where the build differs from the sections above, this section records what the code does today.

- **Renderer:** `supabase/functions/_lib/reports/deep_dive_v2/`. `buildDeepDiveV2Html(report)` returns the whole
  page. Charts are server-side SVG, so the page reads without JavaScript. The one client script (hashed in the CSP)
  adds the theme switch, the reading switch, the chip highlight and the price box. The share page `GET /r/:token`
  uses it and falls back to the v1 layout if it throws (log `deep_dive_v2_render_failed`).
- **PDF (2026-11-24):** the PDF is the page printed, so it always matches the page. The share page has a "Save
  PDF" button (`window.print()`). In the app, Export PDF used to draw its own one-page PDF (`createPdfExport` in
  `ReportExport.kt`); it now prints the loaded in-app page with Android's print framework (`DeepDivePagePrinter`,
  system dialog, "Save as PDF"). The classic view and an offline copy keep `createPdfExport`. The print always
  holds the full story: the Short version is for the screen only. Print CSS: A4, light colours, no app chrome, the cover on page 1, chapters flowing with a thin rule
  between them, the "Show table" tables closed as on screen, page numbers bottom right. A typed price is printed.
  The M4 route `GET /v1/reports/:id/export/pdf` (old institutional layout, no browser) is not called by the app
  (contract.md lists it under routes Kotlin does not call) and is unchanged.
- **In the app (D3, 2026-11-24):** `GET /v1/reports/:id/page` (user bearer token) serves the same page, with the
  same access rules as `GET /reports/:id`, the same CSP and the same editorial fallback as the share page, and
  `cache-control: private, no-store`. Loading and the fallback are shared code (`_lib/reports/deep_dive_page.ts`).
  `?theme=light|dark` sets `html[data-theme]` on the server, so the page opens in the app's theme with no flash.
  `?embed=1` drops the page's app bar (so the theme switch) and the "Get the Thesis app" link, and pins the chip
  nav to the top under the app's own bar; a sample report keeps its sample label. Other values of either are
  ignored. The client script never touches `html[data-theme]` on a page without the theme switch, and with
  nothing stored the switch starts from the server's theme. The Deep Dive screen shows the page in a WebView
  and keeps the native screen as the fallback (offline, a failed load after one token refresh on a 401, sample
  reports, the offline copy of a report) and as a "Classic view" the user can pick.
- **Fact pack v1:** `report.fact_pack`, built by the worker (`apps/dexter-worker/src/fact-pack`) from SEC company
  facts and submissions only, in fixture and live mode alike. Up to 11 fiscal years, the latest filing, the
  filings of the last 12 months and the concept behind each field. Segments, regions, owners and prices are listed
  in `missing` until their phases. Legacy reports without a fact pack map their `annual_history` through
  `adapter.ts`; their model-written prose is never shown.
- **Kill switches as built:** four fixed tests on SEC figures, the same for every company:
  1. sales growth stays above the base-case growth minus 4 points (never below 0%), with the growth of the years
     before the one that is judged (DECISIONS D34);
  2. operating margin stays above the average of the earlier years (up to five, not counting the latest) minus
     3 points (never below 0%);
  3. free cash flow stays at or above 80% of net profit, over the last 3 years;
  4. the share count rises less than 1% a year.

  The lines of 1 and 2 for the next year are shown apart, under Risks. The report says that the tests do not look at debt.
- **Banks, lenders, brokers and insurers as built** (`_lib/sec/financial.ts`, D34), until the variants of 3.1 exist: no test 3,
  no score for cash against debt, no debt, cash or free cash flow figures. The
  report says why, and is not sold.
- **The light on cash (D37)** never says that a profit is not real. When the cash came in and equipment took it, it says
  that. When the profit usually does arrive as cash and this time did not, and the numbers do not say why, it says "Look
  here", names the years and points to a one-time payment or gain. It is then the weakest argument in "Let us disagree".
- **The company's own reasons (D41):** where an AI read the reports, a change of a main figure is followed by the sentence of
  the report that says why, word for word, after "The company says:". Without a clear sentence nothing stands there.
  Only the four tests judge; where one-time events that the reports name could have decided one, it gets "No judgement". A company that lends to its customers gets no score for
  its debt; a power company or a landlord is not judged on free cash flow. The page says why in each case.
- **Missing years:** a one-year change only compares with the fiscal year just before the latest. When that year
  is not on record the page says so and shows no change.
- **Currency:** money is shown in the fact pack's currency ($, €, £, else the ISO code). For a non-USD pack the price
  box and every price comparison are off, with a note, until the filing-date exchange rate and ADR ratio exist.
- **Scorecard:** Profitability, Growth and Cash against debt, each 0 to 10, higher is better, with the year and what it
  measures. Absolute bands for now; ranks against an index wait for the phase 2 peer data.
- **Bottom line:** keeps a short story (the answer, what keeps it going, and the closest test to its line), then the
  four tests with the latest reading.
- **Type:** Newsreader (SIL Open Font License) for titles, numbers and story text, embedded as a small subset; the
  system sans for labels and tables. The page weighs about 300 KB.
- **Reuse:** the fingerprint prefers `fact_pack.latest_filing.period_label`, and the worker posts the same label
  to `POST /internal/financials/ingest`, which updates `ticker_coverage`. A job that refreshes coverage when a new
  filing lands is still to build.
