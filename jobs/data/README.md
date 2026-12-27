# Data scripts (M3)

These scripts run the old `data-openbb` fetch logic inside a GitHub Actions run.
Each one builds a payload and sends it to an internal route of the `api` function.
They never hold the database password. They only know `THESIS_API_URL` and `THESIS_INTERNAL_TOKEN`.

## Scripts

- `run_macro.py` builds the body the old `GET /v1/official/macro?scope=daily` returned, for the
  previous US trading day in New York. It posts `{market_date, macro}` to `/internal/macro-stress/dispatch`.
- `run_calendar.py` builds the earnings calendar for today through 14 days ahead (New York dates).
  It posts `{start_date, end_date, events}` to `/internal/calendar/sync`.
  In live mode it is skipped: Yahoo allows personal use only (`EARNINGS_CALENDAR_LICENSED`, DECISIONS.md D8).
- `run_prices.py` asks `/internal/data/price-tickers` which tickers need a price. It builds end-of-day
  closes with the `PRICE_PROVIDER` adapter and posts `{market_date, prices}` to `/internal/data/prices/ingest`,
  50 tickers per call. The default provider `none` reports every ticker unavailable, as before.
- `run_official_refresh.py` (weekly) fetches official company truth for each ticker in
  `SCHEDULER_OFFICIAL_SOURCE_TICKERS` and the official daily macro, and posts their canonical events
  to `/internal/canonical-events/ingest`. It is a port of the old scheduler's `/internal/official/refresh`.
  Run as a script, it first runs `run_ticker_registry.py`.
- `run_ticker_registry.py` (weekly, inside the official-source step; or by hand) reads the SEC's free public
  company list (`company_tickers_exchange.json`), keeps the NYSE and NASDAQ rows, writes class shares with a dot
  (BRK-B becomes BRK.B; the api resolves both spellings), and posts them in batches of 1000 to
  `/internal/tickers/registry/ingest`, then `/internal/tickers/registry/finalize`, which marks rows that left the
  list as delisted. A list under 1000 rows, or a run where fewer rows arrived than were sent, delists nothing.
  This table is what ticker search and following a name check. By hand: set `THESIS_API_URL`,
  `THESIS_INTERNAL_TOKEN` and `SEC_USER_AGENT` (an app name and a contact, as the SEC asks) and run
  `python jobs/data/run_ticker_registry.py`; `--dry-run` downloads and counts only, `--file` reads a saved copy.
  A sync never undoes a manual block: `is_supported` is set only on a new row, a `suspended` row stays suspended,
  and a row from another feed keeps its data. Being in the registry makes a ticker searchable and followable,
  not buildable: a new Deep Dive build (paid AI calls) also needs the ticker in `DEEP_DIVE_BUILD_TICKERS`
  (api function secret, comma list or `*`, default `AAPL`).

  **First load after deploy (owner, once).** Nothing fills the registry at deploy time; until the first load it
  holds only AAPL, so search, Follow and Compare still miss MSFT/NVDA (phone test T-01, N-01, N-04, Compare).
  1. Deploy the `api` function (it brings `/internal/tickers/registry/ingest` and `/finalize`).
  2. Make sure `SEC_USER_AGENT` is set (repo secret or variable, `<app name> <contact>`; without it the script
     sends a placeholder contact, which the SEC may refuse with 403).
  3. Run the free one-time load: `THESIS_API_URL=... THESIS_INTERNAL_TOKEN=... SEC_USER_AGENT=...
     python jobs/data/run_ticker_registry.py` (it reads one SEC file and calls the api; no AI, no report build).
  4. Check read-only: `select count(*) from app.ticker_registry where listing_status = 'active' and
     is_supported` should give several thousand rows. Then the phone re-test of T-01, N-01, N-04 and Compare can
     start.

- `run_pulse.py` builds the inputs of one Market Pulse issue, exactly what the old product-api fetched from
  data-openbb (market tape, official macro, structural context, official company truth per ticker, the earnings
  calendar for the next 7 days) and news-ingest (approved headlines, first-party context). It posts
  `{cycle_start, cycle_end, inputs}` to `/internal/pulse/dispatch`, with the window from
  `jobs/daily/daily_steps.py` (`pulse_cycle_window`). The api builds and stores the issue inside the request.
  A failed source is sent as an error envelope, so the issue shows it as unavailable. A failed job exits 1.
  Sources: `market_tape.py`, `structural.py`, `news_ingest.py`, `first_party.py` (copies of the old services).
  Live numbers: `official_live.py` reads the Treasury yields, the Federal Reserve's dollar index, the OFR stress index and the
  BLS series. None needs a key. A source that is down is named as missing; the others still arrive.
  In live mode `fund_tape.py` adds the funds whose closes are stored (`GET /internal/data/fund-closes`).
  In live mode the news input is first stored and then read back from the news store for the whole window.
- `run_news.py` (three times on weekdays, `rebuild-news.yml`) reads every news source and the SEC filings of the
  tickers people follow, and posts `{items, sources}` to `/internal/news/ingest`. It stores nothing in fixture mode.

- `run_sec_prices.py` (Mondays and Thursdays, `rebuild-sec-prices.yml`) looks for a new price file at the SEC, which comes
  twice a month. With a new one it reads ten years of files again and stores one share price a month, and every day the
  files hold (for the price at a report, D27), for about 5,100
  companies (`sec_prices.py`, DECISIONS D18). It needs `SEC_USER_AGENT` with a contact address.
- `run_iex.py` (each morning after a trading day, `rebuild-iex.yml`) reads the closes of 17 US funds from the free day
  file of the IEX exchange and posts `{market_date, closes}` to `/internal/data/fund-closes/ingest`. A file is 8 to 24
  GB and is read as a stream, two to five minutes with `isal` (`requirements-iex.txt`). It fills the last two trading days, so
  a run with nothing to do ends at once, and a file that is a trading day late is a failed run. The close is the last
  regular trade on IEX itself (`iex_hist.py`), so it can differ by a cent or so from the official close.
  Where the funds are shown, IEX's credit line and a link to its terms must be too. The api secret `IEX_FUNDS=off` stops
  this job and takes the funds out of every issue (DECISIONS.md D8).

## News sources and what may be shown

`news_ingest.py` reads two kinds of feed, and the kind decides what is kept:

| Kind | Sources | What is kept |
| --- | --- | --- |
| `official_public` | Federal Reserve, SEC, ECB, EIA and BEA press feeds; SEC EDGAR filings per company (`company_filings.py`) | Headline, link, time. Filing headlines are written by us ("Apple Inc. filed an 8-K: results of operations"). |
| `headline_link_only` | WSJ Markets and WSJ World News public feeds | Headline cut to 120 characters, source name, link, time. Nothing else is read from the feed. |

Publisher text is never copied: no summary, no first paragraph, no article page. The 120-character cut is the
"very short extract" limit of Romanian Law 8/1996 art. 94^1 (EU Directive 2019/790 art. 15); AP v. Meltwater (2013)
is the US case against showing a headline with the opening sentence in a paid product. Do not add a publisher
source by reading its web pages, and do not raise the limit. Publisher feeds are off until the
owner has permission and sets the repository variable `NEWS_PUBLISHER_HEADLINES=licensed`. A new publisher feed needs the owner's yes; a paid news licence does too.

`company_match.py` finds the companies a headline names (names from `fixtures/sp500_universe.csv`).

The evaluator steps (war room, kill switch, digest and so on) are in `jobs/daily/run_step.py`.
It calls one route by name and follows `next_cursor` pages: when an answer has a `next_cursor`,
it sends the same body again with `cursor` set, up to 50 pages.

## Modules

`api_client.py` sends requests with retries. `retry.py` has the backoff and the in-process rate limiter
that replaces Redis. `market_time.py` has New York time and US trading days. `official.py`,
`earnings_calendar.py`, `eod_prices.py` and `schema_check.py` are copies of the old service logic.
`fixtures/` and `schemas/` are copies of the old golden files and contract schemas.

## Environment

| Name | Needed | Meaning |
| --- | --- | --- |
| `THESIS_API_URL` | yes | Base URL of the `api` function. https only (http only for localhost). |
| `THESIS_INTERNAL_TOKEN` | yes | Sent as `x-internal-token`. Never logged. |
| `DATA_OPENBB_FIXTURE_MODE` | no | Fixture data unless this is `false`, `0` or `no`. In the workflows, the repository variable `THESIS_DATA_LIVE=true` turns live mode on. |
| `PRICE_PROVIDER` | no | Price adapter. Default `none`. |
| `EARNINGS_CALENDAR_LICENSED` | no | `true` once the earnings calendar has a source with display rights. Default: off in live mode. |
| `SEC_USER_AGENT` | live only | Name and contact email for SEC requests. |
| `SCHEDULER_OFFICIAL_SOURCE_TICKERS` | no | Comma list for the weekly refresh. Default `AAPL,MSFT,TSLA`. |
| `MARKET_PULSE_TICKERS` | no | Comma list of Pulse tickers. Default `AAPL,MSFT,TSLA`. Must match the api's setting of the same name. |
| `STEP_TIMEOUT_SECONDS` | no | Time budget for one step, retries included. Default 600. |
| `FINBASE_READ_TOKEN` | no | Read token for the private OpenBB fork. The workflows install the fork only in live mode when it is set. No script needs it today. |

The scripts log one JSON line per event: route path, status code and counts. They do not log the token,
the base URL, response bodies or emails.

## Run locally in fixture mode

Fixture mode needs only the Python 3.11 standard library.

```
python -m pip install -r jobs/data/requirements-dev.txt
python -m pytest jobs
THESIS_API_URL=http://localhost:54321/functions/v1/api THESIS_INTERNAL_TOKEN=<local token> python jobs/data/run_macro.py
THESIS_API_URL=... THESIS_INTERNAL_TOKEN=... python jobs/daily/run_step.py monitor-recompute
python jobs/daily/guard.py
```

Exit codes: 0 done or skipped, 1 failed, 2 missing or bad settings.
